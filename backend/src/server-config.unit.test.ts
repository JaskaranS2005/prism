import assert from "node:assert/strict";
import test from "node:test";

import { configureHttpServer, httpServerLimits, shutdownTimeoutMs } from "./server-config.js";

test("HTTP server limits are applied consistently", () => {
  const server = {
    requestTimeout: 0,
    headersTimeout: 0,
    keepAliveTimeout: 0,
    maxRequestsPerSocket: 0,
  };

  assert.equal(configureHttpServer(server), server);
  assert.deepEqual(server, httpServerLimits);
  assert.ok(server.headersTimeout < server.requestTimeout);
  assert.equal(shutdownTimeoutMs, 10_000);
});
