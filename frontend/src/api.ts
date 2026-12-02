const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api/v1").replace(
  /\/$/,
  ""
);

const ACCESS_KEY = "prism.accessToken";
const REFRESH_KEY = "prism.refreshToken";
const USER_KEY = "prism.user";

type ApiEnvelope<T> = {
  success: boolean;
  message: string;
  data?: T;
  errors?: { message: string }[];
};
type Tokens = { accessToken: string; refreshToken: string };

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function saveSession(tokens: Tokens, user: unknown) {
  sessionStorage.setItem(ACCESS_KEY, tokens.accessToken);
  sessionStorage.setItem(REFRESH_KEY, tokens.refreshToken);
  sessionStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function readSession() {
  const rawUser = sessionStorage.getItem(USER_KEY);
  if (!rawUser) return null;
  try {
    return JSON.parse(rawUser) as { id: string; fullName: string; email: string; role: string };
  } catch {
    clearSession();
    return null;
  }
}

export function clearSession() {
  sessionStorage.removeItem(ACCESS_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
  sessionStorage.removeItem(USER_KEY);
}

async function refreshAccessToken() {
  const refreshToken = sessionStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return false;

  try {
    const response = await fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    const body = (await response.json()) as ApiEnvelope<Tokens & { user: unknown }>;
    if (!response.ok || !body.data) {
      clearSession();
      return false;
    }
    saveSession(body.data, body.data.user);
    return true;
  } catch {
    return false;
  }
}

export async function api<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const token = sessionStorage.getItem(ACCESS_KEY);
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (response.status === 401 && retry && (await refreshAccessToken())) {
    return api<T>(path, options, false);
  }

  const body = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok) {
    const detail = body.errors
      ?.map((item) => item.message)
      .filter(Boolean)
      .join(" ");
    throw new ApiError(detail || body.message || "Something went wrong.", response.status);
  }
  return body.data as T;
}

export function apiUrl(path: string) {
  return `${API_BASE}${path}`;
}
