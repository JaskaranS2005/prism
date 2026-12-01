import { RoleType } from "../../generated/prisma/client.js";
import ApiError from "../../utils/ApiError.js";
import { comparePassword, hashPassword } from "../../utils/password.js";
import {
  createUser,
  findRoleByName,
  findUserByEmail,
  findUserByPhone,
  recordSuccessfulLogin,
  createRefreshToken,
  changePassword,
  findRefreshToken,
  findUserForPasswordChange,
  rotateRefreshToken,
  revokeRefreshToken,
} from "./repository.js";
import {
  ChangePasswordInput,
  LoginUserInput,
  RefreshTokenInput,
  RegisterUserInput,
} from "./types.js";
import { changePasswordSchema } from "./validation.js";
import { generateAccessToken } from "../../config/jwt.js";
import { createRefreshToken as createRefreshTokenValue, hashRefreshToken } from "./token.js";
export async function registerUser(data: RegisterUserInput) {
  const existingEmail = await findUserByEmail(data.email);

  if (existingEmail) {
    throw new ApiError(409, "Email already exists.");
  }

  const existingPhone = await findUserByPhone(data.phone);

  if (existingPhone) {
    throw new ApiError(409, "Phone number already exists.");
  }

  const citizenRole = await findRoleByName(RoleType.CITIZEN);

  if (!citizenRole) {
    throw new ApiError(500, "Citizen role not found.");
  }

  const passwordHash = await hashPassword(data.password);

  return createUser({
    fullName: data.fullName,
    email: data.email,
    phone: data.phone,
    passwordHash,
    roleId: citizenRole.id,
  });
}
export async function loginUser(data: LoginUserInput) {
  const user = await findUserByEmail(data.email);

  if (!user) {
    throw new ApiError(401, "Invalid email or password.");
  }

  if (!user.isActive) {
    throw new ApiError(403, "Your account has been deactivated.");
  }

  const isPasswordValid = await comparePassword(data.password, user.passwordHash);

  if (!isPasswordValid) {
    throw new ApiError(401, "Invalid email or password.");
  }

  await recordSuccessfulLogin(user.id);

  const accessToken = generateAccessToken({
    userId: user.id,
    role: user.role.name,
  });
  const refreshToken = createRefreshTokenValue();
  await createRefreshToken({
    userId: user.id,
    tokenHash: refreshToken.tokenHash,
    expiresAt: refreshToken.expiresAt,
  });

  return {
    accessToken,
    refreshToken: refreshToken.token,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role.name,
      isVerified: user.isVerified,
    },
  };
}

export async function refreshAccessToken(data: RefreshTokenInput) {
  const tokenHash = hashRefreshToken(data.refreshToken);
  const storedToken = await findRefreshToken(tokenHash);

  if (!storedToken || storedToken.revokedAt || storedToken.expiresAt <= new Date()) {
    throw new ApiError(401, "Invalid or expired refresh token.");
  }

  if (!storedToken.user.isActive) {
    throw new ApiError(403, "Your account has been deactivated.");
  }

  const nextRefreshToken = createRefreshTokenValue();
  const rotated = await rotateRefreshToken({
    tokenHash,
    newTokenHash: nextRefreshToken.tokenHash,
    userId: storedToken.user.id,
    expiresAt: nextRefreshToken.expiresAt,
  });

  if (!rotated) {
    throw new ApiError(401, "Invalid or expired refresh token.");
  }

  return {
    accessToken: generateAccessToken({
      userId: storedToken.user.id,
      role: storedToken.user.role.name,
    }),
    refreshToken: nextRefreshToken.token,
    user: {
      id: storedToken.user.id,
      fullName: storedToken.user.fullName,
      email: storedToken.user.email,
      phone: storedToken.user.phone,
      role: storedToken.user.role.name,
      isVerified: storedToken.user.isVerified,
    },
  };
}

export async function logoutUser(data: RefreshTokenInput) {
  await revokeRefreshToken(hashRefreshToken(data.refreshToken));
}

export async function changeUserPassword(userId: string, data: ChangePasswordInput) {
  changePasswordSchema.parse(data);
  const user = await findUserForPasswordChange(userId);

  if (!user || !user.isActive) {
    throw new ApiError(403, "Inactive or unknown users cannot change passwords.");
  }

  if (!(await comparePassword(data.currentPassword, user.passwordHash))) {
    throw new ApiError(401, "Current password is incorrect.");
  }

  await changePassword(userId, await hashPassword(data.newPassword));
}
