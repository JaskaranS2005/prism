import assert from "node:assert/strict";
import test from "node:test";

import { RoleType } from "../../generated/prisma/client.js";
import { hasScopeAccess } from "./scope.js";

test("SUPER_ADMIN can access any administrative scope", () => {
  assert.equal(hasScopeAccess(RoleType.SUPER_ADMIN, undefined, { stateId: "other-state" }), true);
});

test("administrators cannot access a resource outside their scope", () => {
  const cases = [
    [RoleType.STATE_ADMIN, { stateId: "state-a" }, { stateId: "state-b" }],
    [RoleType.DISTRICT_ADMIN, { districtId: "district-a" }, { districtId: "district-b" }],
    [
      RoleType.MUNICIPAL_ADMIN,
      { municipalityId: "municipality-a" },
      { municipalityId: "municipality-b" },
    ],
    [RoleType.DEPARTMENT_HEAD, { departmentId: "department-a" }, { departmentId: "department-b" }],
  ] as const;

  for (const [role, userScope, resourceScope] of cases) {
    assert.equal(hasScopeAccess(role, userScope, resourceScope), false, role);
  }
});

test("OFFICER has no administrative management scope", () => {
  assert.equal(
    hasScopeAccess(
      RoleType.OFFICER,
      { departmentId: "department-a" },
      { departmentId: "department-a" }
    ),
    false
  );
});
