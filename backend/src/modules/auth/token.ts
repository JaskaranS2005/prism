import { createHash, randomBytes } from "node:crypto";

import { env } from "../../config/env.js";

const durationUnits = {
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
  w: 604_800_000,
  y: 31_536_000_000,
} as const;

function durationToMilliseconds(duration: string): number {
  const match = /^(\d+)(s|m|h|d|w|y)$/.exec(duration);

  if (!match) {
    throw new Error("Invalid refresh token duration.");
  }

  return Number(match[1]) * durationUnits[match[2] as keyof typeof durationUnits];
}

export function createRefreshToken() {
  const token = randomBytes(48).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + durationToMilliseconds(env.REFRESH_TOKEN_EXPIRES_IN));

  return { token, tokenHash, expiresAt };
}

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
