import assert from "node:assert/strict";
import test from "node:test";

import { RoleType } from "../../generated/prisma/client.js";
import { ComplaintPriority, ComplaintStatus } from "../../generated/prisma/client.js";
import {
  buildManagedComplaintScopeFilter,
  buildManagedComplaintFilter,
  buildMyComplaintFilter,
  buildAssignedComplaintFilter,
  buildActiveDepartmentsFilter,
  canViewComplaintInScope,
  createComplaintService,
  isComplaintAssignable,
  isComplaintRejectable,
  isComplaintPriorityMutable,
  isAllowedComplaintStatusTransition,
} from "./service.js";
import {
  complaintHistoryQuerySchema,
  complaintIdParamSchema,
  complaintResourceParamSchema,
  createComplaintSchema,
  managedComplaintsQuerySchema,
  activeDepartmentsQuerySchema,
  myComplaintsQuerySchema,
  updateComplaintPrioritySchema,
} from "./validation.js";

test("complaint lifecycle allows only the next status", () => {
  const allowedTransitions = [
    [ComplaintStatus.PENDING, ComplaintStatus.UNDER_REVIEW],
    [ComplaintStatus.REOPENED, ComplaintStatus.UNDER_REVIEW],
    [ComplaintStatus.UNDER_REVIEW, ComplaintStatus.IN_PROGRESS],
    [ComplaintStatus.IN_PROGRESS, ComplaintStatus.RESOLVED],
  ] as const;

  for (const [currentStatus, nextStatus] of allowedTransitions) {
    assert.equal(isAllowedComplaintStatusTransition(currentStatus, nextStatus), true);
  }
});

test("only citizens can create complaints", async () => {
  await assert.rejects(
    createComplaintService("government-user-id", RoleType.OFFICER, {
      title: "Unauthorized complaint attempt",
      description: "An officer must not create a citizen complaint.",
      departmentId: "department-id",
    }),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 403);
      return true;
    }
  );
});

test("complaint text inputs are trimmed before validation", () => {
  const complaint = createComplaintSchema.parse({
    title: "  Pothole report  ",
    description: "  This description is long enough to be valid.  ",
    departmentId: "00000000-0000-0000-0000-000000000000",
  });

  assert.equal(complaint.title, "Pothole report");
  assert.equal(complaint.description, "This description is long enough to be valid.");
  assert.throws(() =>
    createComplaintSchema.parse({
      title: "     ",
      description: "This description is long enough to be valid.",
      departmentId: "00000000-0000-0000-0000-000000000000",
    })
  );
});

test("complaint lifecycle rejects skips and terminal-state changes", () => {
  const rejectedTransitions = [
    [ComplaintStatus.PENDING, ComplaintStatus.IN_PROGRESS],
    [ComplaintStatus.RESOLVED, ComplaintStatus.CLOSED],
    [ComplaintStatus.RESOLVED, ComplaintStatus.REOPENED],
    [ComplaintStatus.CLOSED, ComplaintStatus.PENDING],
    [ComplaintStatus.DISPUTED, ComplaintStatus.CLOSED],
    [ComplaintStatus.REJECTED, ComplaintStatus.UNDER_REVIEW],
  ] as const;

  for (const [currentStatus, nextStatus] of rejectedTransitions) {
    assert.equal(isAllowedComplaintStatusTransition(currentStatus, nextStatus), false);
  }
});

test("closed and rejected complaints cannot be assigned", () => {
  assert.equal(isComplaintAssignable(ComplaintStatus.PENDING), true);
  assert.equal(isComplaintAssignable(ComplaintStatus.DISPUTED), true);
  assert.equal(isComplaintAssignable(ComplaintStatus.CLOSED), false);
  assert.equal(isComplaintAssignable(ComplaintStatus.REJECTED), false);
});

test("complaint rejection is limited to non-terminal workflow states", () => {
  assert.equal(isComplaintRejectable(ComplaintStatus.PENDING), true);
  assert.equal(isComplaintRejectable(ComplaintStatus.IN_PROGRESS), true);
  assert.equal(isComplaintRejectable(ComplaintStatus.REOPENED), true);
  assert.equal(isComplaintRejectable(ComplaintStatus.RESOLVED), false);
  assert.equal(isComplaintRejectable(ComplaintStatus.REJECTED), false);
  assert.equal(isComplaintRejectable(ComplaintStatus.CLOSED), false);
});

test("complaint priority cannot change after terminal closure or rejection", () => {
  assert.equal(isComplaintPriorityMutable(ComplaintStatus.PENDING), true);
  assert.equal(isComplaintPriorityMutable(ComplaintStatus.RESOLVED), true);
  assert.equal(isComplaintPriorityMutable(ComplaintStatus.REJECTED), false);
  assert.equal(isComplaintPriorityMutable(ComplaintStatus.CLOSED), false);
});

test("complaint priority validation accepts known priorities only", () => {
  assert.deepEqual(updateComplaintPrioritySchema.parse({ priority: "HIGH" }), {
    priority: ComplaintPriority.HIGH,
  });
  assert.throws(() => updateComplaintPrioritySchema.parse({ priority: "CRITICAL" }));
});

test("managed complaint filters follow administrative scope", () => {
  assert.deepEqual(buildManagedComplaintScopeFilter(RoleType.STATE_ADMIN, { stateId: "state-a" }), {
    department: { municipality: { district: { stateId: "state-a" } } },
  });
  assert.deepEqual(
    buildManagedComplaintScopeFilter(RoleType.DISTRICT_ADMIN, { districtId: "district-a" }),
    { department: { municipality: { districtId: "district-a" } } }
  );
  assert.deepEqual(
    buildManagedComplaintScopeFilter(RoleType.MUNICIPAL_ADMIN, {
      municipalityId: "municipality-a",
    }),
    { department: { municipalityId: "municipality-a" } }
  );
  assert.deepEqual(
    buildManagedComplaintScopeFilter(RoleType.DEPARTMENT_HEAD, {
      departmentId: "department-a",
    }),
    { departmentId: "department-a" }
  );
});

test("managed complaint listing rejects administrators without scope", () => {
  assert.throws(
    () => buildManagedComplaintScopeFilter(RoleType.STATE_ADMIN, null),
    (error: unknown) => {
      assert.equal((error as { statusCode?: number }).statusCode, 403);
      return true;
    }
  );
});

test("managed complaint filters preserve scope while narrowing status and priority", () => {
  assert.deepEqual(
    buildManagedComplaintFilter(
      RoleType.DISTRICT_ADMIN,
      { districtId: "district-a" },
      {
        status: ComplaintStatus.IN_PROGRESS,
        priority: ComplaintPriority.HIGH,
        page: 1,
        pageSize: 25,
      }
    ),
    {
      department: { municipality: { districtId: "district-a" } },
      status: ComplaintStatus.IN_PROGRESS,
      priority: ComplaintPriority.HIGH,
    }
  );
});

test("officer queue filters stay bound to the authenticated officer", () => {
  assert.deepEqual(
    buildAssignedComplaintFilter("officer-a", {
      status: ComplaintStatus.IN_PROGRESS,
      priority: ComplaintPriority.HIGH,
      page: 1,
      pageSize: 25,
    }),
    {
      assignedOfficerId: "officer-a",
      status: ComplaintStatus.IN_PROGRESS,
      priority: ComplaintPriority.HIGH,
    }
  );
});

test("active department directory filters include active hierarchy and bounded pagination", () => {
  const query = activeDepartmentsQuerySchema.parse({
    stateId: "00000000-0000-4000-8000-000000000001",
    districtId: "00000000-0000-4000-8000-000000000002",
  });
  assert.deepEqual(query, {
    stateId: "00000000-0000-4000-8000-000000000001",
    districtId: "00000000-0000-4000-8000-000000000002",
    page: 1,
    pageSize: 50,
  });
  assert.deepEqual(buildActiveDepartmentsFilter(query), {
    isActive: true,
    municipality: {
      is: {
        isActive: true,
        district: {
          is: {
            isActive: true,
            id: "00000000-0000-4000-8000-000000000002",
            state: {
              is: {
                isActive: true,
                id: "00000000-0000-4000-8000-000000000001",
              },
            },
          },
        },
      },
    },
  });
  assert.throws(() => activeDepartmentsQuerySchema.parse({ pageSize: "101" }));
});

test("complaint detail access honors administrator scope", () => {
  assert.equal(
    canViewComplaintInScope(RoleType.STATE_ADMIN, { stateId: "state-a" }, { stateId: "state-a" }),
    true
  );
  assert.equal(
    canViewComplaintInScope(RoleType.STATE_ADMIN, { stateId: "state-a" }, { stateId: "state-b" }),
    false
  );
  assert.equal(canViewComplaintInScope(RoleType.CITIZEN, undefined, { stateId: "state-a" }), false);
});

test("managed complaint query defaults are bounded", () => {
  assert.deepEqual(managedComplaintsQuerySchema.parse({}), {
    page: 1,
    pageSize: 25,
  });
  assert.deepEqual(
    managedComplaintsQuerySchema.parse({
      status: "RESOLVED",
      priority: "URGENT",
      page: "2",
      pageSize: "50",
    }),
    { status: ComplaintStatus.RESOLVED, priority: ComplaintPriority.URGENT, page: 2, pageSize: 50 }
  );
  assert.throws(() => managedComplaintsQuerySchema.parse({ pageSize: "101" }));
  assert.throws(() => managedComplaintsQuerySchema.parse({ page: "10001" }));
});

test("my complaints query defaults are bounded", () => {
  assert.deepEqual(myComplaintsQuerySchema.parse({}), { page: 1, pageSize: 25 });
  assert.deepEqual(
    myComplaintsQuerySchema.parse({
      status: "DISPUTED",
      priority: "URGENT",
      page: "2",
      pageSize: "50",
    }),
    {
      status: ComplaintStatus.DISPUTED,
      priority: ComplaintPriority.URGENT,
      page: 2,
      pageSize: 50,
    }
  );
  assert.throws(() => myComplaintsQuerySchema.parse({ pageSize: "101" }));
  assert.throws(() => myComplaintsQuerySchema.parse({ page: "10001" }));
});

test("my complaint filters remain restricted to the authenticated creator", () => {
  assert.deepEqual(
    buildMyComplaintFilter("citizen-a", {
      status: ComplaintStatus.RESOLVED,
      priority: ComplaintPriority.HIGH,
      page: 1,
      pageSize: 25,
    }),
    {
      createdById: "citizen-a",
      status: ComplaintStatus.RESOLVED,
      priority: ComplaintPriority.HIGH,
    }
  );
});

test("complaint history query defaults are bounded", () => {
  assert.deepEqual(complaintHistoryQuerySchema.parse({}), { page: 1, pageSize: 25 });
  assert.deepEqual(complaintHistoryQuerySchema.parse({ page: "2", pageSize: "50" }), {
    page: 2,
    pageSize: 50,
  });
  assert.throws(() => complaintHistoryQuerySchema.parse({ pageSize: "101" }));
  assert.throws(() => complaintHistoryQuerySchema.parse({ page: "10001" }));
});

test("complaint route IDs must be UUIDs", () => {
  assert.throws(() => complaintIdParamSchema.parse({ id: "not-a-uuid" }));
  assert.throws(() => complaintResourceParamSchema.parse({ complaintId: "not-a-uuid" }));
});
