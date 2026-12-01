import assert from "node:assert/strict";
import test from "node:test";

import { notificationIdParamSchema, notificationsQuerySchema } from "./validation.js";

test("notification queries have bounded pagination and optional read filtering", () => {
  assert.deepEqual(notificationsQuerySchema.parse({}), { page: 1, pageSize: 25 });
  assert.deepEqual(notificationsQuerySchema.parse({ isRead: "false", page: "2" }), {
    isRead: false,
    page: 2,
    pageSize: 25,
  });
  assert.throws(() => notificationsQuerySchema.parse({ pageSize: "101" }));
  assert.throws(() => notificationsQuerySchema.parse({ page: "10001" }));
});

test("notification IDs must be UUIDs", () => {
  assert.throws(() => notificationIdParamSchema.parse({ notificationId: "not-a-uuid" }));
});
