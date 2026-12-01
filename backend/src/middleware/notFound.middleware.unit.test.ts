import assert from "node:assert/strict";
import test from "node:test";

import ApiError from "../utils/ApiError.js";
import notFound from "./notFound.middleware.js";

test("notFound forwards a 404 ApiError with the requested URL", () => {
  let forwardedError: unknown;

  notFound({ originalUrl: "/api/v1/unknown" } as never, {} as never, (error: unknown) => {
    forwardedError = error;
  });

  assert.ok(forwardedError instanceof ApiError);
  assert.equal((forwardedError as ApiError).statusCode, 404);
  assert.equal((forwardedError as ApiError).message, "Route /api/v1/unknown not found");
});
