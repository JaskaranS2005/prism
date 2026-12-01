import assert from "node:assert/strict";
import test from "node:test";

import { RoleType } from "../../generated/prisma/client.js";
import {
  buildGovernmentUserListFilter,
  buildGovernmentUserScopeFilter,
  buildAdministrativeHierarchyFilters,
  createGovernmentUserService,
  listAuditLogsService,
  updateGovernmentUserStatusService,
} from "./service.js";
import {
  createGovernmentUserSchema,
  governmentUserIdParamSchema,
  governmentUsersQuerySchema,
  auditLogsQuerySchema,
} from "./validation.js";

const target = {
  fullName: "Security Test User",
  email: "security-test@example.invalid",
  phone: "9876543210",
  password: "ValidPass1!",
  role: RoleType.STATE_ADMIN,
  stateId: "state-a",
};

const assertForbidden = async (creatorRole: RoleType, targetRole: RoleType) => {
  await assert.rejects(
    createGovernmentUserService("creator-id", creatorRole, {
      ...target,
      role: targetRole,
    }),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 403);
      return true;
    }
  );
};

test("administrators can only create the next role in the hierarchy", async () => {
  const cases = [
    [RoleType.SUPER_ADMIN, RoleType.DISTRICT_ADMIN],
    [RoleType.STATE_ADMIN, RoleType.STATE_ADMIN],
    [RoleType.DISTRICT_ADMIN, RoleType.STATE_ADMIN],
    [RoleType.DISTRICT_ADMIN, RoleType.DISTRICT_ADMIN],
    [RoleType.MUNICIPAL_ADMIN, RoleType.STATE_ADMIN],
    [RoleType.MUNICIPAL_ADMIN, RoleType.MUNICIPAL_ADMIN],
    [RoleType.DEPARTMENT_HEAD, RoleType.STATE_ADMIN],
    [RoleType.DEPARTMENT_HEAD, RoleType.DEPARTMENT_HEAD],
  ] as const;

  for (const [creatorRole, targetRole] of cases) {
    await assertForbidden(creatorRole, targetRole);
  }
});

test("CITIZEN cannot create a government user", async () => {
  await assert.rejects(
    createGovernmentUserService("creator-id", RoleType.CITIZEN, target),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 403);
      return true;
    }
  );
});

test("OFFICER cannot create a government user", async () => {
  await assert.rejects(
    createGovernmentUserService("creator-id", RoleType.OFFICER, target),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 403);
      return true;
    }
  );
});

test("government-user listing excludes citizens for SUPER_ADMIN", () => {
  assert.deepEqual(buildGovernmentUserScopeFilter(RoleType.SUPER_ADMIN, null), {
    role: { name: { not: RoleType.CITIZEN } },
  });
});

test("administrative hierarchy filters follow requester scope", () => {
  assert.deepEqual(
    buildAdministrativeHierarchyFilters(RoleType.STATE_ADMIN, { stateId: "state-a" }),
    {
      state: { isActive: true, id: "state-a" },
      district: { isActive: true },
      municipality: { isActive: true },
      department: { isActive: true },
    }
  );
  assert.deepEqual(
    buildAdministrativeHierarchyFilters(RoleType.DEPARTMENT_HEAD, {
      departmentId: "department-a",
    }),
    {
      state: {
        isActive: true,
        districts: {
          some: {
            isActive: true,
            municipalities: {
              some: {
                isActive: true,
                departments: { some: { id: "department-a", isActive: true } },
              },
            },
          },
        },
      },
      district: {
        isActive: true,
        municipalities: {
          some: {
            isActive: true,
            departments: { some: { id: "department-a", isActive: true } },
          },
        },
      },
      municipality: {
        isActive: true,
        departments: { some: { id: "department-a", isActive: true } },
      },
      department: { isActive: true, id: "department-a" },
    }
  );
});

test("government-user listing is restricted to the requester scope", () => {
  assert.deepEqual(
    buildGovernmentUserScopeFilter(RoleType.DISTRICT_ADMIN, {
      stateId: "state-a",
      districtId: "district-a",
    }),
    {
      role: { name: { not: RoleType.CITIZEN } },
      administrativeAssignment: { is: { districtId: "district-a" } },
    }
  );
});

test("government-user listing filters preserve scope while narrowing role and status", () => {
  assert.deepEqual(
    buildGovernmentUserListFilter(
      RoleType.STATE_ADMIN,
      { stateId: "state-a" },
      { role: RoleType.OFFICER, isActive: false, page: 1, pageSize: 25 }
    ),
    {
      AND: [
        {
          role: { name: { not: RoleType.CITIZEN } },
          administrativeAssignment: { is: { stateId: "state-a" } },
        },
        { role: { name: RoleType.OFFICER } },
        { isActive: false },
      ],
    }
  );
});

test("government-user listing rejects administrators without scope", () => {
  assert.throws(
    () => buildGovernmentUserScopeFilter(RoleType.STATE_ADMIN, null),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 403);
      return true;
    }
  );
});

test("government-user status changes cannot target the requester", async () => {
  await assert.rejects(
    updateGovernmentUserStatusService("requester-id", RoleType.SUPER_ADMIN, "requester-id", false),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 400);
      return true;
    }
  );
});

test("government-user query defaults are bounded", () => {
  assert.deepEqual(governmentUsersQuerySchema.parse({}), {
    page: 1,
    pageSize: 25,
  });
  assert.deepEqual(governmentUsersQuerySchema.parse({ page: "2", pageSize: "50" }), {
    page: 2,
    pageSize: 50,
  });
  assert.throws(() => governmentUsersQuerySchema.parse({ pageSize: "101" }));
  assert.throws(() => governmentUsersQuerySchema.parse({ page: "10001" }));
  assert.deepEqual(governmentUsersQuerySchema.parse({ role: "OFFICER", isActive: "false" }), {
    role: RoleType.OFFICER,
    isActive: false,
    page: 1,
    pageSize: 25,
  });
  assert.throws(() => governmentUsersQuerySchema.parse({ isActive: "yes" }));
});

test("audit-log queries are bounded and filtered", () => {
  assert.deepEqual(auditLogsQuerySchema.parse({}), { page: 1, pageSize: 25 });
  assert.deepEqual(
    auditLogsQuerySchema.parse({
      action: "COMPLAINT_REJECTED",
      entityType: "COMPLAINT",
      page: "2",
    }),
    { action: "COMPLAINT_REJECTED", entityType: "COMPLAINT", page: 2, pageSize: 25 }
  );
  assert.throws(() => auditLogsQuerySchema.parse({ pageSize: "101" }));
  assert.throws(() => auditLogsQuerySchema.parse({ page: "10001" }));
});

test("audit logs are restricted to SUPER_ADMIN", async () => {
  await assert.rejects(
    listAuditLogsService("requester-id", RoleType.STATE_ADMIN, { page: 1, pageSize: 25 }),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 403);
      return true;
    }
  );
});

test("government-user route IDs must be UUIDs", () => {
  assert.throws(() => governmentUserIdParamSchema.parse({ userId: "not-a-uuid" }));
});

test("government-user passwords follow the strong password policy", () => {
  assert.throws(() =>
    createGovernmentUserSchema.parse({
      fullName: "Weak Password User",
      email: "weak-password@example.invalid",
      phone: "9876543210",
      password: "password",
      role: "STATE_ADMIN",
      stateId: "00000000-0000-0000-0000-000000000000",
    })
  );
});

test("government-user contact fields are normalized and validated", () => {
  const user = createGovernmentUserSchema.parse({
    fullName: "  Normalized User  ",
    email: " Admin@Example.com ",
    phone: " 9876543210 ",
    password: "ValidPass1!",
    role: "STATE_ADMIN",
    stateId: "00000000-0000-0000-0000-000000000000",
  });

  assert.equal(user.email, "admin@example.com");
  assert.equal(user.phone, "9876543210");
  assert.equal(user.fullName, "Normalized User");
  assert.throws(() => createGovernmentUserSchema.parse({ ...user, phone: "1234567890" }));
});
