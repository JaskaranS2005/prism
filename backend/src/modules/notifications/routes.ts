import { Router } from "express";

import { authenticate } from "../../middleware/auth.middleware.js";
import {
  getNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "./controller.js";

const router = Router();

router.get("/", authenticate, getNotifications);
router.get("/unread-count", authenticate, getUnreadNotificationCount);
router.patch("/read-all", authenticate, markAllNotificationsRead);
router.patch("/:notificationId/read", authenticate, markNotificationRead);

export default router;
