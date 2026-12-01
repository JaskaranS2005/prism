import assert from "node:assert/strict";
import test from "node:test";

import { envSchema } from "./env.js";

const validEnvironment = {
  DATABASE_URL: "postgresql://user:password@example.com:5432/prism",
  JWT_SECRET: "a".repeat(32),
};

test("environment validation applies safe defaults", () => {
  const result = envSchema.parse(validEnvironment);

  assert.equal(result.PORT, 8000);
  assert.equal(result.JWT_EXPIRES_IN, "7d");
  assert.equal(result.REFRESH_TOKEN_EXPIRES_IN, "30d");
  assert.equal(result.TRUST_PROXY, false);
});

test("environment validation rejects unsafe runtime configuration", () => {
  assert.throws(() => envSchema.parse({ ...validEnvironment, PORT: 0 }));
  assert.throws(() => envSchema.parse({ ...validEnvironment, PORT: 70000 }));
  assert.throws(() => envSchema.parse({ ...validEnvironment, JWT_EXPIRES_IN: "forever" }));
  assert.throws(() =>
    envSchema.parse({ ...validEnvironment, REFRESH_TOKEN_EXPIRES_IN: "forever" })
  );
  assert.throws(() => envSchema.parse({ ...validEnvironment, CORS_ORIGIN: "ftp://example.com" }));
  assert.throws(() => envSchema.parse({ ...validEnvironment, TRUST_PROXY: "sometimes" }));
  assert.throws(() =>
    envSchema.parse({ ...validEnvironment, DATABASE_URL: "https://example.com" })
  );
  assert.throws(() =>
    envSchema.parse({ ...validEnvironment, DIRECT_DATABASE_URL: "https://example.com" })
  );
});
