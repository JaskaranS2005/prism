import assert from "node:assert/strict";
import test from "node:test";

import { getRequestId } from "./request-id.middleware.js";

test("request IDs preserve safe client IDs", () => {
  assert.equal(getRequestId("client-request-1"), "client-request-1");
});

test("request IDs replace unsafe or oversized client IDs", () => {
  const generated = getRequestId("request id with spaces");
  assert.match(generated, /^[0-9a-f-]{36}$/);

  const oversized = getRequestId("a".repeat(129));
  assert.match(oversized, /^[0-9a-f-]{36}$/);
});
