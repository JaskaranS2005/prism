import assert from "node:assert/strict";
import test from "node:test";

import { RoleType } from "../generated/prisma/client.js";
import { authorize } from "./authorize.middleware.js";

test("authorize allows an authenticated role on the allowlist", () => {
  let receivedError: unknown;
  let nextCalled = false;

  authorize(RoleType.STATE_ADMIN)(
    { user: { role: RoleType.STATE_ADMIN } } as never,
    {} as never,
    (error?: unknown) => {
      receivedError = error;
      nextCalled = true;
    }
  );

  assert.equal(receivedError, undefined);
  assert.equal(nextCalled, true);
});

test("authorize rejects an authenticated role outside the allowlist", () => {
  let receivedError: unknown;

  authorize(RoleType.STATE_ADMIN)(
    { user: { role: RoleType.CITIZEN } } as never,
    {} as never,
    (error?: unknown) => {
      receivedError = error;
    }
  );

  assert.equal((receivedError as { statusCode?: number }).statusCode, 403);
  assert.equal((receivedError as Error).message, "Access denied.");
});

test("authorize rejects requests without authentication", () => {
  let receivedError: unknown;

  authorize(RoleType.STATE_ADMIN)({} as never, {} as never, (error?: unknown) => {
    receivedError = error;
  });

  assert.equal((receivedError as { statusCode?: number }).statusCode, 401);
  assert.equal((receivedError as Error).message, "Authentication required.");
});
