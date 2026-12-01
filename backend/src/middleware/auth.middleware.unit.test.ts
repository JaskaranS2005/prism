import assert from "node:assert/strict";
import test from "node:test";

import { authenticate } from "./auth.middleware.js";

test("missing authorization is rejected with 401", async () => {
  let receivedError: unknown;

  await authenticate({ headers: {} } as never, {} as never, (error?: unknown) => {
    receivedError = error;
  });

  assert.equal((receivedError as { statusCode?: number }).statusCode, 401);
  assert.equal((receivedError as Error).message, "Authentication required.");
});

test("malformed bearer tokens are rejected with 401", async () => {
  let receivedError: unknown;

  await authenticate(
    { headers: { authorization: "Bearer malformed-token" } } as never,
    {} as never,
    (error?: unknown) => {
      receivedError = error;
    }
  );

  assert.equal((receivedError as { statusCode?: number }).statusCode, 401);
  assert.equal((receivedError as Error).message, "Invalid or expired token.");
});

test("bearer headers with extra segments are rejected with 401", async () => {
  let receivedError: unknown;

  await authenticate(
    { headers: { authorization: "Bearer malformed-token extra" } } as never,
    {} as never,
    (error?: unknown) => {
      receivedError = error;
    }
  );

  assert.equal((receivedError as { statusCode?: number }).statusCode, 401);
  assert.equal((receivedError as Error).message, "Authentication required.");
});
