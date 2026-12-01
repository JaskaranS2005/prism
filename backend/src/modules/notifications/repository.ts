import { Prisma } from "../../generated/prisma/client.js";

import { prisma } from "../../lib/prisma.js";
import { NotificationQuery } from "./types.js";

export async function listNotifications(userId: string, query: NotificationQuery) {
  const where: Prisma.NotificationWhereInput = {
    userId,
    ...(query.isRead === undefined ? {} : { isRead: query.isRead }),
  };

  const [items, total] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        isRead: true,
        complaintId: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
    prisma.notification.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize),
    },
  };
}

export async function countUnreadNotifications(userId: string) {
  const unreadCount = await prisma.notification.count({
    where: { userId, isRead: false },
  });

  return { unreadCount };
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const result = await prisma.notification.updateMany({
    where: { id: notificationId, userId },
    data: { isRead: true },
  });

  if (result.count === 0) {
    return null;
  }

  return prisma.notification.findUnique({
    where: { id: notificationId },
    select: {
      id: true,
      type: true,
      title: true,
      message: true,
      isRead: true,
      complaintId: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function markAllNotificationsRead(userId: string) {
  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true },
  });

  return { updatedCount: result.count };
}
