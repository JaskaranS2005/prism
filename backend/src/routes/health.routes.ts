import { Router } from "express";
import { prisma } from "../lib/prisma.js";

const router = Router();

type DatabaseCheck = () => Promise<unknown>;

export async function isDatabaseReady(
  checkDatabase: DatabaseCheck = () => prisma.$queryRaw`SELECT 1`
) {
  try {
    await checkDatabase();
    return true;
  } catch {
    return false;
  }
}

router.get("/", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "PRISM Backend is running",
    timestamp: new Date().toISOString(),
  });
});

router.get("/ready", async (_req, res) => {
  if (!(await isDatabaseReady())) {
    return res.status(503).json({
      success: false,
      message: "Service unavailable.",
      status: "not_ready",
      timestamp: new Date().toISOString(),
    });
  }

  return res.status(200).json({
    success: true,
    message: "PRISM Backend is ready",
    status: "ready",
    timestamp: new Date().toISOString(),
  });
});

export default router;
