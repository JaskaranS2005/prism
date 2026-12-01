import { z } from "zod";

import { emailSchema, indianPhoneSchema, strongPasswordSchema } from "../../utils/validation.js";

export const registerUserSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, "Full name must be at least 3 characters.")
    .max(100, "Full name cannot exceed 100 characters."),

  email: emailSchema,

  phone: indianPhoneSchema,

  password: strongPasswordSchema,
});

export const loginUserSchema = z.object({
  email: emailSchema,

  password: z.string().min(1, "Password is required."),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(1).max(512),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required."),
    newPassword: strongPasswordSchema,
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "New password must be different from the current password.",
    path: ["newPassword"],
  });

export type RegisterUserSchema = z.infer<typeof registerUserSchema>;
export type LoginUserSchema = z.infer<typeof loginUserSchema>;
export type RefreshTokenSchema = z.infer<typeof refreshTokenSchema>;
export type ChangePasswordSchema = z.infer<typeof changePasswordSchema>;
