import app from "./app.js";

import { env } from "./config/env.js";
import { prisma } from "./lib/prisma.js";
import { configureHttpServer, shutdownTimeoutMs } from "./server-config.js";

const server = configureHttpServer(
  app.listen(env.PORT, () => {
    console.log(`🚀 Server running in ${env.NODE_ENV} mode on http://localhost:${env.PORT}`);
  })
);

let isShuttingDown = false;

async function shutdown(signal: string) {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;
  console.log(`Received ${signal}; shutting down gracefully.`);

  const forceCloseTimer = setTimeout(() => {
    console.error("Graceful shutdown timed out; closing active connections.");
    server.closeAllConnections();
  }, shutdownTimeoutMs);
  forceCloseTimer.unref();

  server.close(async (error) => {
    clearTimeout(forceCloseTimer);

    if (error) {
      console.error("Failed to close the HTTP server:", error);
      process.exitCode = 1;
    }

    try {
      await prisma.$disconnect();
    } catch (disconnectError) {
      console.error("Failed to disconnect Prisma:", disconnectError);
      process.exitCode = 1;
    }
  });
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));
