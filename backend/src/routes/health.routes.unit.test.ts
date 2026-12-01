import assert from "node:assert/strict";
import test from "node:test";

import { isDatabaseReady } from "./health.routes.js";

test("database readiness is true when the database check succeeds", async () => {
  assert.equal(await isDatabaseReady(async () => undefined), true);
});

test("database readiness is false when the database check fails", async () => {
  assert.equal(
    await isDatabaseReady(async () => {
      throw new Error("database unavailable");
    }),
    false
  );
});
