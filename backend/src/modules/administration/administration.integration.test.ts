import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

import { RoleType } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { hashPassword } from "../../utils/password.js";
import { refreshAccessToken } from "../auth/service.js";
import { createRefreshToken } from "../auth/token.js";
import {
  createGovernmentUserService,
  getGovernmentUserService,
  getAdministrativeHierarchyService,
  listGovernmentUsersService,
  listAuditLogsService,
  updateGovernmentUserStatusService,
} from "./service.js";

type Scope = {
  stateId?: string;
  districtId?: string;
  municipalityId?: string;
  departmentId?: string;
};

type Fixture = {
  stateId: string;
  districtId: string;
  municipalityId: string;
  departmentId: string;
  userIds: string[];
};

const testUser = (role: RoleType, suffix: string, scope: Scope) => ({
  fullName: `Integration ${role}`,
  email: `integration-${suffix}@example.invalid`,
  phone: `9${randomUUID().replace(/\D/g, "").slice(0, 9)}`,
  password: "ValidPass1!",
  role,
  ...scope,
});

async function createFixture(tag: string): Promise<Fixture> {
  return prisma.$transaction(async (tx) => {
    const state = await tx.state.create({
      data: { name: `${tag} State`, code: tag.toUpperCase() },
    });
    const district = await tx.district.create({
      data: { name: `${tag} District`, stateId: state.id },
    });
    const municipality = await tx.municipality.create({
      data: { name: `${tag} Municipality`, districtId: district.id },
    });
    const department = await tx.department.create({
      data: { name: `${tag} Department`, municipalityId: municipality.id },
    });

    return {
      stateId: state.id,
      districtId: district.id,
      municipalityId: municipality.id,
      departmentId: department.id,
      userIds: [],
    };
  });
}

async function createCreator(fixture: Fixture, role: RoleType, scope: Scope) {
  const roleRecord = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  const id = await prisma.user.create({
    data: {
      fullName: `Integration ${role}`,
      email: `integration-creator-${randomUUID()}@example.invalid`,
      phone: `8${randomUUID().replace(/\D/g, "").padEnd(9, "0").slice(0, 9)}`,
      passwordHash: await hashPassword("ValidPass1!"),
      roleId: roleRecord.id,
      administrativeAssignment: { create: scope },
    },
    select: { id: true },
  });

  fixture.userIds.push(id.id);
  return id.id;
}

async function assertServiceError(
  creatorId: string,
  creatorRole: RoleType,
  data: ReturnType<typeof testUser>,
  expectedStatus: number
) {
  await assert.rejects(
    createGovernmentUserService(creatorId, creatorRole, data),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, expectedStatus);
      return true;
    }
  );
}

test("administrative creation rejects cross-scope and mismatched hierarchy targets", async () => {
  const tag = `it${randomUUID().replace(/-/g, "").slice(0, 10)}`;
  let branchA: Fixture | undefined;
  let branchB: Fixture | undefined;

  try {
    branchA = await createFixture(`${tag}a`);
    branchB = await createFixture(`${tag}b`);

    const stateAdmin = await createCreator(branchA, RoleType.STATE_ADMIN, {
      stateId: branchA.stateId,
    });
    const districtAdmin = await createCreator(branchA, RoleType.DISTRICT_ADMIN, {
      stateId: branchA.stateId,
      districtId: branchA.districtId,
    });
    const municipalAdmin = await createCreator(branchA, RoleType.MUNICIPAL_ADMIN, {
      stateId: branchA.stateId,
      districtId: branchA.districtId,
      municipalityId: branchA.municipalityId,
    });
    const departmentHead = await createCreator(branchA, RoleType.DEPARTMENT_HEAD, {
      stateId: branchA.stateId,
      districtId: branchA.districtId,
      municipalityId: branchA.municipalityId,
      departmentId: branchA.departmentId,
    });
    const foreignStateAdmin = await createCreator(branchB, RoleType.STATE_ADMIN, {
      stateId: branchB.stateId,
    });
    const createdOfficer = await createGovernmentUserService(
      departmentHead,
      RoleType.DEPARTMENT_HEAD,
      testUser(RoleType.OFFICER, "created-officer", {
        stateId: branchA.stateId,
        districtId: branchA.districtId,
        municipalityId: branchA.municipalityId,
        departmentId: branchA.departmentId,
      })
    );
    branchA.userIds.push(createdOfficer.id);

    await prisma.user.update({ where: { id: departmentHead }, data: { isActive: false } });
    await assertServiceError(
      departmentHead,
      RoleType.DEPARTMENT_HEAD,
      testUser(RoleType.OFFICER, "inactive-creator", {
        stateId: branchA.stateId,
        districtId: branchA.districtId,
        municipalityId: branchA.municipalityId,
        departmentId: branchA.departmentId,
      }),
      403
    );
    await prisma.user.update({ where: { id: departmentHead }, data: { isActive: true } });

    const scopedHierarchy = await getAdministrativeHierarchyService(
      stateAdmin,
      RoleType.STATE_ADMIN
    );
    assert.deepEqual(
      scopedHierarchy.map((state) => state.id),
      [branchA.stateId]
    );
    assert.deepEqual(
      scopedHierarchy[0]?.districts.map((district) => district.id),
      [branchA.districtId]
    );
    assert.deepEqual(
      scopedHierarchy[0]?.districts[0]?.municipalities.map((municipality) => municipality.id),
      [branchA.municipalityId]
    );
    assert.deepEqual(
      scopedHierarchy[0]?.districts[0]?.municipalities[0]?.departments.map(
        (department) => department.id
      ),
      [branchA.departmentId]
    );

    const scopedUsers = await listGovernmentUsersService(stateAdmin, RoleType.STATE_ADMIN, {
      page: 1,
      pageSize: 25,
    });
    assert.ok(scopedUsers.items.length >= 4);
    assert.ok(
      scopedUsers.items.every((user) => user.administrativeAssignment?.stateId === branchA?.stateId)
    );

    await assert.rejects(
      listAuditLogsService(stateAdmin, RoleType.SUPER_ADMIN, { page: 1, pageSize: 25 }),
      (error: unknown) => {
        assert.equal((error as { statusCode?: number }).statusCode, 403);
        return true;
      }
    );

    await assert.rejects(
      getAdministrativeHierarchyService(stateAdmin, RoleType.DISTRICT_ADMIN),
      (error: unknown) => {
        assert.equal((error as { statusCode?: number }).statusCode, 403);
        return true;
      }
    );

    await prisma.user.update({ where: { id: stateAdmin }, data: { isActive: false } });
    await assert.rejects(
      listGovernmentUsersService(stateAdmin, RoleType.STATE_ADMIN, { page: 1, pageSize: 25 }),
      (error: unknown) => {
        assert.equal((error as { statusCode?: number }).statusCode, 403);
        return true;
      }
    );
    await prisma.user.update({ where: { id: stateAdmin }, data: { isActive: true } });

    const createdAuditLog = await prisma.auditLog.findFirst({
      where: {
        actorId: departmentHead,
        entityId: createdOfficer.id,
        action: "GOVERNMENT_USER_CREATED",
      },
    });
    assert.deepEqual(createdAuditLog?.metadata, {
      role: RoleType.OFFICER,
      stateId: branchA.stateId,
      districtId: branchA.districtId,
      municipalityId: branchA.municipalityId,
      departmentId: branchA.departmentId,
    });

    const createdUserDetails = await getGovernmentUserService(
      departmentHead,
      RoleType.DEPARTMENT_HEAD,
      createdOfficer.id
    );
    assert.equal(createdUserDetails.id, createdOfficer.id);
    assert.equal(createdUserDetails.role.name, RoleType.OFFICER);
    assert.equal("passwordHash" in createdUserDetails, false);

    await prisma.user.update({ where: { id: departmentHead }, data: { isActive: false } });
    await assert.rejects(
      getGovernmentUserService(departmentHead, RoleType.DEPARTMENT_HEAD, createdOfficer.id),
      (error: unknown) => {
        assert.equal((error as { statusCode?: number }).statusCode, 403);
        return true;
      }
    );
    await prisma.user.update({ where: { id: departmentHead }, data: { isActive: true } });

    await assert.rejects(
      getGovernmentUserService(foreignStateAdmin, RoleType.STATE_ADMIN, createdOfficer.id),
      (error: unknown) => {
        assert.equal((error as { statusCode?: number }).statusCode, 403);
        return true;
      }
    );

    const refreshToken = createRefreshToken();
    const deactivatedUserToken = await prisma.refreshToken.create({
      data: {
        userId: departmentHead,
        tokenHash: refreshToken.tokenHash,
        expiresAt: refreshToken.expiresAt,
      },
    });

    const deactivatedUser = await updateGovernmentUserStatusService(
      stateAdmin,
      RoleType.STATE_ADMIN,
      departmentHead,
      false
    );
    assert.equal(deactivatedUser.isActive, false);
    const revokedToken = await prisma.refreshToken.findUniqueOrThrow({
      where: { id: deactivatedUserToken.id },
      select: { revokedAt: true },
    });
    assert.ok(revokedToken.revokedAt instanceof Date);

    const reactivatedUser = await updateGovernmentUserStatusService(
      stateAdmin,
      RoleType.STATE_ADMIN,
      departmentHead,
      true
    );
    assert.equal(reactivatedUser.isActive, true);
    await assert.rejects(
      refreshAccessToken({ refreshToken: refreshToken.token }),
      (error: unknown) => {
        assert.equal((error as { statusCode?: number }).statusCode, 401);
        return true;
      }
    );

    const statusAuditLog = await prisma.auditLog.findFirst({
      where: {
        actorId: stateAdmin,
        entityId: departmentHead,
        action: "GOVERNMENT_USER_STATUS_CHANGED",
      },
      orderBy: { createdAt: "desc" },
    });
    assert.deepEqual(statusAuditLog?.metadata, { isActive: true });

    await prisma.user.update({ where: { id: stateAdmin }, data: { isActive: false } });
    await assert.rejects(
      updateGovernmentUserStatusService(stateAdmin, RoleType.STATE_ADMIN, departmentHead, false),
      (error: unknown) => {
        assert.equal((error as { statusCode?: number }).statusCode, 403);
        return true;
      }
    );
    await prisma.user.update({ where: { id: stateAdmin }, data: { isActive: true } });

    await assert.rejects(
      updateGovernmentUserStatusService(stateAdmin, RoleType.STATE_ADMIN, foreignStateAdmin, false),
      (error: unknown) => {
        assert.equal((error as { statusCode?: number }).statusCode, 403);
        return true;
      }
    );

    await assertServiceError(
      stateAdmin,
      RoleType.STATE_ADMIN,
      testUser(RoleType.DISTRICT_ADMIN, "state-outside", {
        stateId: branchB.stateId,
        districtId: branchB.districtId,
      }),
      403
    );
    await assertServiceError(
      districtAdmin,
      RoleType.DISTRICT_ADMIN,
      testUser(RoleType.MUNICIPAL_ADMIN, "district-outside", {
        stateId: branchB.stateId,
        districtId: branchB.districtId,
        municipalityId: branchB.municipalityId,
      }),
      403
    );
    await assertServiceError(
      municipalAdmin,
      RoleType.MUNICIPAL_ADMIN,
      testUser(RoleType.DEPARTMENT_HEAD, "municipality-outside", {
        stateId: branchB.stateId,
        districtId: branchB.districtId,
        municipalityId: branchB.municipalityId,
        departmentId: branchB.departmentId,
      }),
      403
    );
    await assertServiceError(
      departmentHead,
      RoleType.DEPARTMENT_HEAD,
      testUser(RoleType.OFFICER, "department-outside", {
        stateId: branchB.stateId,
        districtId: branchB.districtId,
        municipalityId: branchB.municipalityId,
        departmentId: branchB.departmentId,
      }),
      403
    );

    await assertServiceError(
      stateAdmin,
      RoleType.STATE_ADMIN,
      testUser(RoleType.DISTRICT_ADMIN, "district-state-mismatch", {
        stateId: branchA.stateId,
        districtId: branchB.districtId,
      }),
      400
    );
    await assertServiceError(
      districtAdmin,
      RoleType.DISTRICT_ADMIN,
      testUser(RoleType.MUNICIPAL_ADMIN, "municipality-district-mismatch", {
        stateId: branchA.stateId,
        districtId: branchA.districtId,
        municipalityId: branchB.municipalityId,
      }),
      400
    );
    await assertServiceError(
      municipalAdmin,
      RoleType.MUNICIPAL_ADMIN,
      testUser(RoleType.DEPARTMENT_HEAD, "department-municipality-mismatch", {
        stateId: branchA.stateId,
        districtId: branchA.districtId,
        municipalityId: branchA.municipalityId,
        departmentId: branchB.departmentId,
      }),
      400
    );
  } finally {
    const userIds = [...(branchA?.userIds ?? []), ...(branchB?.userIds ?? [])];
    if (userIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [{ actorId: { in: userIds } }, { entityId: { in: userIds } }],
        },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (branchB) {
      await prisma.department.delete({ where: { id: branchB.departmentId } });
      await prisma.municipality.delete({ where: { id: branchB.municipalityId } });
      await prisma.district.delete({ where: { id: branchB.districtId } });
      await prisma.state.delete({ where: { id: branchB.stateId } });
    }
    if (branchA) {
      await prisma.department.delete({ where: { id: branchA.departmentId } });
      await prisma.municipality.delete({ where: { id: branchA.municipalityId } });
      await prisma.district.delete({ where: { id: branchA.districtId } });
      await prisma.state.delete({ where: { id: branchA.stateId } });
    }
    await prisma.$disconnect();
  }
});
