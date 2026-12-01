import { Router } from "express";
import { administrationRoutes } from "../modules/administration/index.js";
import { authRouter } from "../modules/auth/index.js";
import healthRouter from "./health.routes.js";
import { complaintRoutes } from "../modules/complaints/index.js";
import { notificationRoutes } from "../modules/notifications/index.js";

const router = Router();

router.use("/health", healthRouter);
router.use("/auth", authRouter);
router.use("/complaints", complaintRoutes);
router.use("/administration", administrationRoutes);
router.use("/notifications", notificationRoutes);
export default router;
