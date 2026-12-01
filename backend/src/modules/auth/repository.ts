import { RoleType } from "../../generated/prisma/client.js";

import { prisma } from "../../lib/prisma.js";
import { RegisterUserInput } from "./types.js";

const authUserSelect = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  isVerified: true,
  isActive: true,
  role: { select: { name: true } },
} as const;

export async function findUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: {
      email,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      passwordHash: true,
      role: {
        select: {
          name: true,
        },
      },
      isActive: true,
      isVerified: true,
    },
  });
}

export async function findUserByPhone(phone: string) {
  return prisma.user.findUnique({
    where: { phone },
  });
}

export async function recordSuccessfulLogin(userId: string, lastLoginAt = new Date()) {
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { lastLoginAt },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "USER_LOGIN_SUCCEEDED",
        entityType: "USER",
        entityId: userId,
      },
    });
  });
}

export async function findRoleByName(role: RoleType) {
  return prisma.role.findUnique({
    where: { name: role },
  });
}

export async function findUserById(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      isActive: true,
      isVerified: true,

      role: {
        select: {
          name: true,
        },
      },

      administrativeAssignment: {
        select: {
          stateId: true,
          districtId: true,
          municipalityId: true,
          departmentId: true,
        },
      },
    },
  });
}

export async function findUserForPasswordChange(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: { id: true, passwordHash: true, isActive: true },
  });
}

export async function changePassword(userId: string, passwordHash: string) {
  return prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });

    await tx.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "USER_PASSWORD_CHANGED",
        entityType: "USER",
        entityId: userId,
      },
    });
  });
}

export async function createUser(
  data: Omit<RegisterUserInput, "password"> & {
    passwordHash: string;
    roleId: string;
  }
) {
  return prisma.user.create({
    data: {
      fullName: data.fullName,
      email: data.email,
      phone: data.phone,
      passwordHash: data.passwordHash,
      roleId: data.roleId,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,

      role: {
        select: {
          name: true,
        },
      },

      createdAt: true,
    },
  });
}

export async function createRefreshToken(data: {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.refreshToken.deleteMany({
      where: {
        userId: data.userId,
        OR: [{ revokedAt: { not: null } }, { expiresAt: { lte: new Date() } }],
      },
    });

    return tx.refreshToken.create({ data });
  });
}

export async function rotateRefreshToken(data: {
  tokenHash: string;
  newTokenHash: string;
  userId: string;
  expiresAt: Date;
}) {
  return prisma.$transaction(async (tx) => {
    const revoked = await tx.refreshToken.updateMany({
      where: {
        tokenHash: data.tokenHash,
        userId: data.userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { revokedAt: new Date() },
    });

    if (revoked.count !== 1) {
      return false;
    }

    await tx.refreshToken.create({
      data: {
        userId: data.userId,
        tokenHash: data.newTokenHash,
        expiresAt: data.expiresAt,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: data.userId,
        action: "USER_TOKEN_REFRESHED",
        entityType: "USER",
        entityId: data.userId,
      },
    });

    return true;
  });
}

export async function findRefreshToken(tokenHash: string) {
  return prisma.refreshToken.findUnique({
    where: { tokenHash },
    include: { user: { select: authUserSelect } },
  });
}

export async function revokeRefreshToken(tokenHash: string) {
  await prisma.$transaction(async (tx) => {
    const token = await tx.refreshToken.findUnique({
      where: { tokenHash },
      select: { userId: true },
    });

    if (!token) {
      return;
    }

    const revoked = await tx.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (revoked.count === 1) {
      await tx.auditLog.create({
        data: {
          actorId: token.userId,
          action: "USER_LOGGED_OUT",
          entityType: "USER",
          entityId: token.userId,
        },
      });
    }
  });
}
