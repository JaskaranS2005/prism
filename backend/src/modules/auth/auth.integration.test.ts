import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

import { RoleType } from "../../generated/prisma/client.js";

import { prisma } from "../../lib/prisma.js";
import { hashPassword } from "../../utils/password.js";
import { changeUserPassword, loginUser, logoutUser, refreshAccessToken } from "./service.js";

test("successful login records the user's last login time", async () => {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: RoleType.CITIZEN } });
  const email = `auth-integration-${randomUUID()}@example.invalid`;
  const phone = randomUUID();
  const user = await prisma.user.create({
    data: {
      fullName: "Authentication Integration User",
      email,
      phone,
      passwordHash: await hashPassword("ValidPass1!"),
      roleId: role.id,
    },
    select: { id: true },
  });

  try {
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: `expired-${randomUUID().replace(/-/g, "")}`,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const result = await loginUser({ email, password: "ValidPass1!" });
    const updatedUser = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { lastLoginAt: true },
    });
    const loginAuditLog = await prisma.auditLog.findFirst({
      where: {
        actorId: user.id,
        entityId: user.id,
        action: "USER_LOGIN_SUCCEEDED",
      },
    });

    assert.ok(result.accessToken);
    assert.ok(result.refreshToken);
    const refreshed = await refreshAccessToken({ refreshToken: result.refreshToken });
    assert.ok(refreshed.accessToken);
    assert.ok(refreshed.refreshToken);
    await assert.rejects(
      refreshAccessToken({ refreshToken: result.refreshToken }),
      (error: unknown) =>
        error instanceof Error && error.message === "Invalid or expired refresh token."
    );

    const storedTokens = await prisma.refreshToken.findMany({ where: { userId: user.id } });
    assert.equal(storedTokens.length, 2);
    assert.equal(
      storedTokens.some((token) => token.expiresAt <= new Date()),
      false
    );
    assert.equal(storedTokens.filter((token) => token.revokedAt).length, 1);
    assert.equal(
      await prisma.auditLog.count({
        where: { actorId: user.id, action: "USER_TOKEN_REFRESHED", entityId: user.id },
      }),
      1
    );

    await logoutUser({ refreshToken: refreshed.refreshToken });
    await assert.rejects(
      refreshAccessToken({ refreshToken: refreshed.refreshToken }),
      (error: unknown) =>
        error instanceof Error && error.message === "Invalid or expired refresh token."
    );
    assert.equal(
      await prisma.auditLog.count({
        where: { actorId: user.id, action: "USER_LOGGED_OUT", entityId: user.id },
      }),
      1
    );
    assert.ok(updatedUser.lastLoginAt instanceof Date);
    assert.equal(loginAuditLog?.entityType, "USER");
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
  }
});

test("changing a password revokes refresh sessions and invalidates the old password", async () => {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: RoleType.CITIZEN } });
  const email = `auth-password-${randomUUID()}@example.invalid`;
  const phone = randomUUID();
  const user = await prisma.user.create({
    data: {
      fullName: "Password Integration User",
      email,
      phone,
      passwordHash: await hashPassword("ValidPass1!"),
      roleId: role.id,
    },
    select: { id: true },
  });

  try {
    const login = await loginUser({ email, password: "ValidPass1!" });
    await assert.rejects(
      changeUserPassword(user.id, {
        currentPassword: "WrongPass1!",
        newPassword: "NewValidPass2!",
      }),
      (error: unknown) =>
        error instanceof Error && error.message === "Current password is incorrect."
    );

    await assert.rejects(
      changeUserPassword(user.id, {
        currentPassword: "ValidPass1!",
        newPassword: "weak",
      }),
      (error: unknown) => error instanceof Error && "issues" in error
    );

    await assert.rejects(
      changeUserPassword(user.id, {
        currentPassword: "ValidPass1!",
        newPassword: "ValidPass1!",
      }),
      (error: unknown) => error instanceof Error && "issues" in error
    );

    await changeUserPassword(user.id, {
      currentPassword: "ValidPass1!",
      newPassword: "NewValidPass2!",
    });

    await assert.rejects(
      loginUser({ email, password: "ValidPass1!" }),
      (error: unknown) => error instanceof Error && error.message === "Invalid email or password."
    );
    const newLogin = await loginUser({ email, password: "NewValidPass2!" });
    assert.ok(newLogin.accessToken);
    await assert.rejects(
      refreshAccessToken({ refreshToken: login.refreshToken }),
      (error: unknown) =>
        error instanceof Error && error.message === "Invalid or expired refresh token."
    );
    assert.equal(
      await prisma.auditLog.count({
        where: { actorId: user.id, action: "USER_PASSWORD_CHANGED", entityId: user.id },
      }),
      1
    );
  } finally {
    await prisma.user.delete({ where: { id: user.id } });
  }
});
