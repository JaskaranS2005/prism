import { z } from "zod";
import { ComplaintPriority, ComplaintStatus } from "../../generated/prisma/client.js";
import { boundedPageSchema } from "../../utils/validation.js";

export const createComplaintSchema = z.object({
  title: z.string().trim().min(5, "Title must be at least 5 characters.").max(150),

  description: z.string().trim().min(20, "Description must be at least 20 characters.").max(5000),

  departmentId: z.uuid(),
});

export const complaintIdParamSchema = z.object({
  id: z.uuid(),
});

export const complaintResourceParamSchema = z.object({
  complaintId: z.uuid(),
});

export const assignComplaintSchema = z.object({
  officerId: z.uuid(),
});
export const updateComplaintPrioritySchema = z.object({
  priority: z.enum(ComplaintPriority),
});
export const updateComplaintStatusSchema = z
  .object({
    status: z.enum(["PENDING", "UNDER_REVIEW", "IN_PROGRESS", "RESOLVED", "REJECTED", "CLOSED"]),

    resolutionNote: z.string().trim().min(10).max(1000).optional(),
  })
  .refine(
    (data) =>
      data.status !== "RESOLVED" ||
      (data.resolutionNote !== undefined && data.resolutionNote.trim().length >= 10),
    {
      message: "Resolution note is required when resolving a complaint.",
      path: ["resolutionNote"],
    }
  );
export const disputeComplaintSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, "Dispute reason must be at least 10 characters.")
    .max(1000, "Dispute reason cannot exceed 1000 characters."),
});
export const reopenComplaintSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, "Reopen reason must be at least 10 characters.")
    .max(1000, "Reopen reason cannot exceed 1000 characters."),
});
export const rejectComplaintSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(10, "Rejection reason must be at least 10 characters.")
    .max(1000, "Rejection reason cannot exceed 1000 characters."),
});

export const managedComplaintsQuerySchema = z.object({
  status: z.enum(ComplaintStatus).optional(),
  priority: z.enum(ComplaintPriority).optional(),
  page: boundedPageSchema,
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const activeDepartmentsQuerySchema = z.object({
  stateId: z.uuid().optional(),
  districtId: z.uuid().optional(),
  municipalityId: z.uuid().optional(),
  page: boundedPageSchema,
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const myComplaintsQuerySchema = z.object({
  status: z.enum(ComplaintStatus).optional(),
  priority: z.enum(ComplaintPriority).optional(),
  page: boundedPageSchema,
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const complaintHistoryQuerySchema = z.object({
  page: boundedPageSchema,
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
