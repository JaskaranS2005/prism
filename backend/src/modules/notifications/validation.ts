import { z } from "zod";
import { boundedPageSchema } from "../../utils/validation.js";

export const notificationsQuerySchema = z.object({
  isRead: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  page: boundedPageSchema,
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const notificationIdParamSchema = z.object({
  notificationId: z.uuid(),
});
