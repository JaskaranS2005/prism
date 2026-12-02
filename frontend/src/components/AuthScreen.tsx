import { useState, type FormEvent } from "react";
import { api, saveSession } from "../api";
import type { Role, SessionUser } from "../types";

type AuthResponse = {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
};

export function AuthScreen({ onLogin }: { onLogin: (user: SessionUser) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "register") {
        await api("/auth/register", {
          method: "POST",
          body: JSON.stringify({ fullName, email, phone, password }),
        });
        setMode("login");
        setPassword("");
        setError("Account created. Sign in to continue.");
        return;
      }
      const result = await api<AuthResponse>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      saveSession(result, result.user);
      onLogin(result.user);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to continue.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-copy">
        <a className="brand" href="#home" aria-label="PRISM home">
          <span className="brand-mark">P</span>
          <span>PRISM</span>
        </a>
        <p className="eyebrow">Public Response &amp; Issue Service Management</p>
        <h1>One place to raise an issue and follow it through.</h1>
        <p className="muted intro-copy">
          Submit a civic complaint, see who is handling it, and follow every update from your
          community service team.
        </p>
        <div className="auth-note">
          <span className="note-dot" />A clear record from submission to resolution
        </div>
      </section>

      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-tabs" role="tablist" aria-label="Account access">
          <button
            className={mode === "login" ? "tab active" : "tab"}
            onClick={() => {
              setMode("login");
              setError("");
            }}
            role="tab"
            aria-selected={mode === "login"}
            type="button"
          >
            Sign in
          </button>
          <button
            className={mode === "register" ? "tab active" : "tab"}
            onClick={() => {
              setMode("register");
              setError("");
            }}
            role="tab"
            aria-selected={mode === "register"}
            type="button"
          >
            Create account
          </button>
        </div>
        <h2 id="auth-title">{mode === "login" ? "Welcome back" : "Create your account"}</h2>
        <p className="muted">
          {mode === "login"
            ? "Sign in to continue to your workspace."
            : "Citizen accounts are free."}
        </p>
        <form className="form-stack" onSubmit={submit}>
          {mode === "register" && (
            <>
              <label>
                Full name
                <input
                  autoComplete="name"
                  minLength={3}
                  maxLength={100}
                  onChange={(event) => setFullName(event.target.value)}
                  required
                  value={fullName}
                />
              </label>
              <label>
                Mobile number
                <input
                  autoComplete="tel"
                  inputMode="numeric"
                  maxLength={10}
                  onChange={(event) => setPhone(event.target.value.replace(/\D/g, ""))}
                  pattern="[6-9][0-9]{9}"
                  placeholder="10 digit Indian number"
                  required
                  value={phone}
                />
              </label>
            </>
          )}
          <label>
            Email address
            <input
              autoComplete="email"
              onChange={(event) => setEmail(event.target.value)}
              required
              type="email"
              value={email}
            />
          </label>
          <label>
            Password
            <input
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={8}
              onChange={(event) => setPassword(event.target.value)}
              required
              type="password"
              value={password}
            />
            {mode === "register" && (
              <small className="field-hint">
                Use 8+ characters with upper, lower, number, and symbol.
              </small>
            )}
          </label>
          {error && (
            <p className={error.startsWith("Account created") ? "notice success" : "notice error"}>
              {error}
            </p>
          )}
          <button className="button primary full-width" disabled={busy} type="submit">
            {busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>
        <p className="auth-footnote">Government accounts are provided by an administrator.</p>
      </section>
    </main>
  );
}

export function displayRole(role: Role) {
  return role
    .split("_")
    .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
    .join(" ");
}
