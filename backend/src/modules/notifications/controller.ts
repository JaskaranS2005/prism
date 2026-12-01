import { NextFunction, Request, Response } from "express";

import { ApiResponse } from "../../utils/ResponseWrapper.js";
import {
  countUnreadNotificationsService,
  listNotificationsService,
  markAllNotificationsReadService,
  markNotificationReadService,
} from "./service.js";
import { notificationIdParamSchema, notificationsQuerySchema } from "./validation.js";

export async function getNotifications(req: Request, res: Response, next: NextFunction) {
  try {
    const query = notificationsQuerySchema.parse(req.query);
    const notifications = await listNotificationsService(req.user!.id, query);

    return res
      .status(200)
      .json(new ApiResponse(true, "Notifications fetched successfully.", notifications));
  } catch (error) {
    next(error);
  }
}

export async function getUnreadNotificationCount(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await countUnreadNotificationsService(req.user!.id);

    return res
      .status(200)
      .json(new ApiResponse(true, "Unread notification count fetched successfully.", result));
  } catch (error) {
    next(error);
  }
}

export async function markNotificationRead(
  req: Request<{ notificationId: string }>,
  res: Response,
  next: NextFunction
) {
  try {
    const { notificationId } = notificationIdParamSchema.parse(req.params);
    const notification = await markNotificationReadService(req.user!.id, notificationId);

    return res
      .status(200)
      .json(new ApiResponse(true, "Notification marked as read.", notification));
  } catch (error) {
    next(error);
  }
}

export async function markAllNotificationsRead(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await markAllNotificationsReadService(req.user!.id);

    return res.status(200).json(new ApiResponse(true, "Notifications marked as read.", result));
  } catch (error) {
    next(error);
  }
}
