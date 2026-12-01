import assert from "node:assert/strict";
import test from "node:test";

import app from "./app.js";

test("Express fingerprinting is disabled", () => {
  assert.equal(app.enabled("x-powered-by"), false);
});
