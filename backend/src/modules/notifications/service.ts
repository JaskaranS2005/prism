import ApiError from "../../utils/ApiError.js";
import { findUserById } from "../auth/repository.js";
import {
  countUnreadNotifications,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "./repository.js";
import { NotificationQuery } from "./types.js";

async function assertActiveRequester(userId: string) {
  const requester = await findUserById(userId);

  if (!requester || !requester.isActive) {
    throw new ApiError(403, "Inactive or unknown users cannot access notifications.");
  }
}

export async function listNotificationsService(userId: string, query: NotificationQuery) {
  await assertActiveRequester(userId);
  return listNotifications(userId, query);
}

export async function countUnreadNotificationsService(userId: string) {
  await assertActiveRequester(userId);
  return countUnreadNotifications(userId);
}

export async function markNotificationReadService(userId: string, notificationId: string) {
  await assertActiveRequester(userId);
  const notification = await markNotificationRead(userId, notificationId);

  if (!notification) {
    throw new ApiError(404, "Notification not found.");
  }

  return notification;
}

export async function markAllNotificationsReadService(userId: string) {
  await assertActiveRequester(userId);
  return markAllNotificationsRead(userId);
}
