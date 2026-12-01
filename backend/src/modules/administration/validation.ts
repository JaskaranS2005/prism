import { z } from "zod";

import {
  boundedPageSchema,
  emailSchema,
  indianPhoneSchema,
  strongPasswordSchema,
} from "../../utils/validation.js";

export const createGovernmentUserSchema = z.object({
  fullName: z.string().trim().min(2).max(100),

  email: emailSchema,

  phone: indianPhoneSchema,

  password: strongPasswordSchema,

  role: z.enum(["STATE_ADMIN", "DISTRICT_ADMIN", "MUNICIPAL_ADMIN", "DEPARTMENT_HEAD", "OFFICER"]),

  stateId: z.string().uuid().optional(),
  districtId: z.string().uuid().optional(),
  municipalityId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
});

export const updateGovernmentUserStatusSchema = z.object({
  isActive: z.boolean(),
});

export const governmentUserIdParamSchema = z.object({
  userId: z.string().uuid(),
});

export const governmentUsersQuerySchema = z.object({
  role: z
    .enum(["STATE_ADMIN", "DISTRICT_ADMIN", "MUNICIPAL_ADMIN", "DEPARTMENT_HEAD", "OFFICER"])
    .optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  page: boundedPageSchema,
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const auditLogsQuerySchema = z.object({
  action: z.string().trim().min(1).max(100).optional(),
  entityType: z.enum(["USER", "COMPLAINT"]).optional(),
  page: boundedPageSchema,
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
