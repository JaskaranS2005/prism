import assert from "node:assert/strict";
import test from "node:test";

import jwt from "jsonwebtoken";
import { verifyAccessToken } from "./jwt.js";
import { env } from "./env.js";

test("invalid JWTs are reported as authentication failures", () => {
  assert.throws(
    () => verifyAccessToken("not-a-jwt"),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 401);
      assert.equal((error as Error).message, "Invalid or expired token.");
      return true;
    }
  );
});

test("signed JWTs with incomplete payloads are rejected", () => {
  const malformedToken = jwt.sign({ role: "CITIZEN" }, env.JWT_SECRET);

  assert.throws(
    () => verifyAccessToken(malformedToken),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 401);
      return true;
    }
  );
});

test("JWTs signed with an unexpected algorithm are rejected", () => {
  const token = jwt.sign({ userId: "user-id", role: "CITIZEN" }, env.JWT_SECRET, {
    algorithm: "HS384",
  });

  assert.throws(
    () => verifyAccessToken(token),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 401);
      return true;
    }
  );
});
