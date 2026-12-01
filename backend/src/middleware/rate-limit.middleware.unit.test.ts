import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import express from "express";

import { createRateLimiter } from "./rate-limit.middleware.js";

test("rate limiter returns the standard API error after the configured limit", async () => {
  const app = express();
  app.get("/limited", createRateLimiter(60_000, 2), (_request, response) => {
    response.status(200).json({ success: true });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  try {
    const url = `http://127.0.0.1:${address.port}/limited`;
    assert.equal((await fetch(url)).status, 200);
    assert.equal((await fetch(url)).status, 200);

    const limitedResponse = await fetch(url);
    assert.equal(limitedResponse.status, 429);
    assert.equal(limitedResponse.headers.get("ratelimit-limit"), "2");
    assert.equal(limitedResponse.headers.get("ratelimit-remaining"), "0");
    assert.deepEqual(await limitedResponse.json(), {
      success: false,
      message: "Too many requests. Please try again later.",
    });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});
