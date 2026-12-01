import assert from "node:assert/strict";
import test from "node:test";

import { Prisma } from "../generated/prisma/client.js";
import { z } from "zod";
import errorHandler from "./error.middleware.js";

test("Zod validation errors return 400 with structured issues", () => {
  let statusCode = 0;
  let body: unknown;

  const response = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(value: unknown) {
      body = value;
      return this;
    },
  };

  let validationError: z.ZodError;
  try {
    z.object({ email: z.email() }).parse({ email: "invalid" });
    throw new Error("Expected validation to fail.");
  } catch (error) {
    validationError = error as z.ZodError;
  }

  errorHandler(validationError!, {} as never, response as never, (() => undefined) as never);

  assert.equal(statusCode, 400);
  assert.deepEqual(body, {
    success: false,
    message: "Validation failed.",
    errors: validationError!.issues,
  });
});

test("error responses include the request correlation ID when available", () => {
  let body: unknown;
  const response = {
    status() {
      return this;
    },
    json(value: unknown) {
      body = value;
      return this;
    },
  };

  errorHandler(
    new Error("unexpected"),
    { requestId: "request-123" } as never,
    response as never,
    (() => undefined) as never
  );

  assert.deepEqual(body, {
    success: false,
    message: "Internal Server Error",
    requestId: "request-123",
  });
});

test("oversized request bodies return 413", () => {
  let statusCode = 0;
  let body: unknown;

  const response = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(value: unknown) {
      body = value;
      return this;
    },
  };

  errorHandler(
    { name: "PayloadTooLargeError", message: "too large", type: "entity.too.large" } as never,
    {} as never,
    response as never,
    (() => undefined) as never
  );

  assert.equal(statusCode, 413);
  assert.deepEqual(body, {
    success: false,
    message: "Request body is too large.",
  });
});

test("Prisma unique constraint errors return 409", () => {
  let statusCode = 0;
  let body: unknown;

  const response = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(value: unknown) {
      body = value;
      return this;
    },
  };

  const duplicateError = new Prisma.PrismaClientKnownRequestError("duplicate", {
    code: "P2002",
    clientVersion: "test",
  });

  errorHandler(duplicateError, {} as never, response as never, (() => undefined) as never);

  assert.equal(statusCode, 409);
  assert.deepEqual(body, {
    success: false,
    message: "A resource with the same unique value already exists.",
  });
});
