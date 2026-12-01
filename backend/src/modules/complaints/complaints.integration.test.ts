import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";

import { ComplaintPriority, ComplaintStatus, RoleType } from "../../generated/prisma/client.js";

import { prisma } from "../../lib/prisma.js";
import { hashPassword } from "../../utils/password.js";
import {
  countUnreadNotificationsService,
  markAllNotificationsReadService,
  markNotificationReadService,
} from "../notifications/service.js";
import {
  assignComplaintService,
  closeComplaintService,
  createComplaintService,
  disputeComplaintService,
  getComplaintStatusHistoryService,
  getComplaintByIdService,
  getManagedComplaintsService,
  getActiveDepartmentsService,
  getAssignedComplaintsService,
  getMyComplaintsService,
  reopenComplaintService,
  rejectComplaintService,
  updateComplaintPriorityService,
  updateComplaintStatusService,
} from "./service.js";
import { assignComplaint, COMPLAINT_STATE_CONFLICT, updateComplaintStatus } from "./repository.js";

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
  complaintIds: string[];
};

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
      complaintIds: [],
    };
  });
}

async function createUser(fixture: Fixture, role: RoleType, scope: Scope) {
  const roleRecord = await prisma.role.findUniqueOrThrow({ where: { name: role } });
  const user = await prisma.user.create({
    data: {
      fullName: `Complaint Integration ${role}`,
      email: `complaint-integration-${randomUUID()}@example.invalid`,
      phone: randomUUID(),
      passwordHash: await hashPassword("ValidPass1!"),
      roleId: roleRecord.id,
      ...(role !== RoleType.CITIZEN ? { administrativeAssignment: { create: scope } } : {}),
    },
    select: { id: true },
  });

  fixture.userIds.push(user.id);
  return user.id;
}

async function assertServiceError(operation: Promise<unknown>, expectedStatus: number) {
  await assert.rejects(operation, (error: unknown) => {
    assert.equal((error as { statusCode?: number }).statusCode, expectedStatus);
    return true;
  });
}

test("complaint mutations reject cross-scope and unauthorized actors", async () => {
  const tag = `ci${randomUUID().replace(/-/g, "").slice(0, 10)}`;
  let branchA: Fixture | undefined;
  let branchB: Fixture | undefined;

  try {
    branchA = await createFixture(`${tag}a`);
    branchB = await createFixture(`${tag}b`);

    const stateAdminA = await createUser(branchA, RoleType.STATE_ADMIN, {
      stateId: branchA.stateId,
    });
    const stateAdminB = await createUser(branchB, RoleType.STATE_ADMIN, {
      stateId: branchB.stateId,
    });
    const inactiveAdmin = await createUser(branchA, RoleType.STATE_ADMIN, {
      stateId: branchA.stateId,
    });
    const officerA = await createUser(branchA, RoleType.OFFICER, {
      stateId: branchA.stateId,
      districtId: branchA.districtId,
      municipalityId: branchA.municipalityId,
      departmentId: branchA.departmentId,
    });
    const officerB = await createUser(branchB, RoleType.OFFICER, {
      stateId: branchB.stateId,
      districtId: branchB.districtId,
      municipalityId: branchB.municipalityId,
      departmentId: branchB.departmentId,
    });
    const citizenA = await createUser(branchA, RoleType.CITIZEN, {});
    const citizenB = await createUser(branchB, RoleType.CITIZEN, {});
    const inactiveCitizen = await createUser(branchA, RoleType.CITIZEN, {});
    await prisma.user.update({ where: { id: inactiveCitizen }, data: { isActive: false } });

    await assertServiceError(
      createComplaintService(inactiveCitizen, RoleType.CITIZEN, {
        title: "Inactive citizen complaint attempt",
        description: "An inactive citizen must not create a new complaint.",
        departmentId: branchA.departmentId,
      }),
      403
    );

    const complaint = await createComplaintService(citizenA, RoleType.CITIZEN, {
      title: "Cross-scope complaint security test",
      description: "This complaint verifies authorization across administrative branches.",
      departmentId: branchA.departmentId,
    });
    branchA.complaintIds.push(complaint.id);

    const activeDepartments = await getActiveDepartmentsService({ page: 1, pageSize: 50 });
    assert.ok(activeDepartments.items.some((item) => item.id === branchA!.departmentId));
    const filteredDepartments = await getActiveDepartmentsService({
      stateId: branchB.stateId,
      page: 1,
      pageSize: 50,
    });
    assert.ok(!filteredDepartments.items.some((item) => item.id === branchA!.departmentId));

    const staleAssignmentTarget = await createComplaintService(citizenA, RoleType.CITIZEN, {
      title: "Assignment race security test",
      description: "This complaint verifies stale assignment updates cannot bypass terminal state.",
      departmentId: branchA.departmentId,
    });
    branchA.complaintIds.push(staleAssignmentTarget.id);
    await prisma.complaint.update({
      where: { id: staleAssignmentTarget.id },
      data: { status: ComplaintStatus.CLOSED },
    });
    await assert.rejects(
      assignComplaint(staleAssignmentTarget.id, officerA, stateAdminA, ComplaintStatus.PENDING),
      (error: unknown) => {
        assert.equal((error as Error).message, COMPLAINT_STATE_CONFLICT);
        return true;
      }
    );

    const staleOfficerTarget = await createComplaintService(citizenA, RoleType.CITIZEN, {
      title: "Assignment ownership race test",
      description: "This complaint verifies reassignment invalidates stale officer updates.",
      departmentId: branchA.departmentId,
    });
    branchA.complaintIds.push(staleOfficerTarget.id);
    await prisma.complaint.update({
      where: { id: staleOfficerTarget.id },
      data: { assignedOfficerId: officerA },
    });
    await prisma.complaint.update({
      where: { id: staleOfficerTarget.id },
      data: { assignedOfficerId: officerB },
    });
    await assert.rejects(
      updateComplaintStatus(
        staleOfficerTarget.id,
        ComplaintStatus.PENDING,
        ComplaintStatus.UNDER_REVIEW,
        officerA,
        undefined,
        officerA
      ),
      (error: unknown) => {
        assert.equal((error as Error).message, COMPLAINT_STATE_CONFLICT);
        return true;
      }
    );

    const managedComplaints = await getManagedComplaintsService(stateAdminA, RoleType.STATE_ADMIN, {
      page: 1,
      pageSize: 25,
    });
    assert.ok(managedComplaints.items.some((item) => item.id === complaint.id));
    const myComplaints = await getMyComplaintsService(citizenA, { page: 1, pageSize: 25 });
    assert.ok(myComplaints.items.some((item) => item.id === complaint.id));
    await assertServiceError(
      getMyComplaintsService(inactiveCitizen, { page: 1, pageSize: 25 }),
      403
    );
    await assertServiceError(getMyComplaintsService(stateAdminA, { page: 1, pageSize: 25 }), 403);
    await assertServiceError(
      getManagedComplaintsService(stateAdminA, RoleType.SUPER_ADMIN, {
        page: 1,
        pageSize: 25,
      }),
      403
    );
    await prisma.user.update({ where: { id: inactiveAdmin }, data: { isActive: false } });
    await assertServiceError(
      getManagedComplaintsService(inactiveAdmin, RoleType.STATE_ADMIN, {
        page: 1,
        pageSize: 25,
      }),
      403
    );
    await prisma.user.update({ where: { id: inactiveAdmin }, data: { isActive: true } });

    await assertServiceError(
      updateComplaintPriorityService(complaint.id, stateAdminB, {
        priority: ComplaintPriority.HIGH,
      }),
      403
    );
    const prioritizedComplaint = await updateComplaintPriorityService(complaint.id, stateAdminA, {
      priority: ComplaintPriority.HIGH,
    });
    assert.equal(prioritizedComplaint.priority, ComplaintPriority.HIGH);

    const priorityAuditLog = await prisma.auditLog.findFirst({
      where: {
        actorId: stateAdminA,
        entityId: complaint.id,
        action: "COMPLAINT_PRIORITY_CHANGED",
      },
    });
    assert.deepEqual(priorityAuditLog?.metadata, {
      from: ComplaintPriority.MEDIUM,
      to: ComplaintPriority.HIGH,
    });

    await getComplaintByIdService(complaint.id, citizenA);
    await assertServiceError(getComplaintByIdService(complaint.id, citizenB), 403);
    await getComplaintByIdService(complaint.id, stateAdminA);
    await assertServiceError(getComplaintByIdService(complaint.id, stateAdminB), 403);

    const createdAuditLog = await prisma.auditLog.findFirst({
      where: {
        actorId: citizenA,
        entityId: complaint.id,
        action: "COMPLAINT_CREATED",
      },
    });
    assert.deepEqual(createdAuditLog?.metadata, { departmentId: branchA.departmentId });

    await assertServiceError(
      assignComplaintService(complaint.id, stateAdminA, { officerId: officerB }),
      403
    );
    await prisma.user.update({ where: { id: inactiveAdmin }, data: { isActive: false } });
    await assertServiceError(
      assignComplaintService(complaint.id, inactiveAdmin, { officerId: officerA }),
      403
    );
    await assignComplaintService(complaint.id, stateAdminA, { officerId: officerA });

    const assignedComplaints = await getAssignedComplaintsService(officerA, {
      page: 1,
      pageSize: 25,
    });
    assert.ok(assignedComplaints.items.some((item) => item.id === complaint.id));
    assert.ok(assignedComplaints.items.every((item) => item.assignedOfficer?.id === officerA));
    await assertServiceError(
      getAssignedComplaintsService(citizenA, { page: 1, pageSize: 25 }),
      403
    );

    const assignmentAuditLog = await prisma.auditLog.findFirst({
      where: {
        actorId: stateAdminA,
        entityId: complaint.id,
        action: "COMPLAINT_ASSIGNED",
      },
    });
    assert.deepEqual(assignmentAuditLog?.metadata, { officerId: officerA });

    const assignmentNotification = await prisma.notification.findFirst({
      where: {
        userId: officerA,
        complaintId: complaint.id,
        type: "COMPLAINT_ASSIGNED",
      },
    });
    assert.equal(assignmentNotification?.isRead, false);
    if (!assignmentNotification) {
      throw new Error("Expected assignment notification.");
    }
    await assertServiceError(markAllNotificationsReadService(inactiveCitizen), 403);
    await assertServiceError(markNotificationReadService(citizenB, assignmentNotification.id), 404);
    const markedNotification = await markNotificationReadService(
      officerA,
      assignmentNotification.id
    );
    assert.equal(markedNotification.isRead, true);
    const readAllResult = await markAllNotificationsReadService(officerA);
    assert.equal(readAllResult.updatedCount, 0);
    assert.deepEqual(await countUnreadNotificationsService(officerA), { unreadCount: 0 });
    assert.deepEqual(await countUnreadNotificationsService(citizenB), { unreadCount: 0 });

    const assignedCitizen = await createUser(branchA, RoleType.CITIZEN, {});
    await prisma.complaint.update({
      where: { id: complaint.id },
      data: { assignedOfficerId: assignedCitizen },
    });
    await assertServiceError(getComplaintByIdService(complaint.id, assignedCitizen), 403);
    await assertServiceError(
      getComplaintStatusHistoryService(complaint.id, assignedCitizen, { page: 1, pageSize: 25 }),
      403
    );
    await assertServiceError(
      updateComplaintStatusService(complaint.id, assignedCitizen, {
        status: ComplaintStatus.UNDER_REVIEW,
      }),
      403
    );
    await prisma.complaint.update({
      where: { id: complaint.id },
      data: { assignedOfficerId: officerA },
    });

    await assertServiceError(
      updateComplaintStatusService(complaint.id, officerB, {
        status: ComplaintStatus.UNDER_REVIEW,
      }),
      403
    );
    await updateComplaintStatusService(complaint.id, officerA, {
      status: ComplaintStatus.UNDER_REVIEW,
    });
    await updateComplaintStatusService(complaint.id, officerA, {
      status: ComplaintStatus.IN_PROGRESS,
    });
    await updateComplaintStatusService(complaint.id, officerA, {
      status: ComplaintStatus.RESOLVED,
      resolutionNote: "Resolution completed for integration security testing.",
    });

    await prisma.user.update({ where: { id: citizenA }, data: { isActive: false } });
    await assertServiceError(
      disputeComplaintService(complaint.id, citizenA, {
        reason: "An inactive creator must not dispute a complaint.",
      }),
      403
    );
    await prisma.user.update({ where: { id: citizenA }, data: { isActive: true } });

    await assertServiceError(
      disputeComplaintService(complaint.id, citizenB, {
        reason: "This outsider must not dispute this complaint.",
      }),
      403
    );
    await assertServiceError(
      reopenComplaintService(complaint.id, officerB, {
        reason: "This outsider must not reopen this complaint.",
      }),
      403
    );
    const disputedComplaint = await disputeComplaintService(complaint.id, citizenA, {
      reason: "The reported issue was not fully resolved.",
    });
    assert.equal(disputedComplaint.status, ComplaintStatus.DISPUTED);

    const reopenedComplaint = await reopenComplaintService(complaint.id, officerA, {
      reason: "The complaint requires another review cycle.",
    });
    assert.equal(reopenedComplaint.status, ComplaintStatus.REOPENED);
    assert.equal(reopenedComplaint.resolvedAt, null);

    await assertServiceError(
      getComplaintStatusHistoryService(complaint.id, citizenB, { page: 1, pageSize: 25 }),
      403
    );

    const closeTarget = await createComplaintService(citizenA, RoleType.CITIZEN, {
      title: "Cross-scope close security test",
      description: "This complaint verifies administrator close scope enforcement.",
      departmentId: branchA.departmentId,
    });
    branchA.complaintIds.push(closeTarget.id);
    await assignComplaintService(closeTarget.id, stateAdminA, { officerId: officerA });
    await updateComplaintStatusService(closeTarget.id, officerA, {
      status: ComplaintStatus.UNDER_REVIEW,
    });
    await updateComplaintStatusService(closeTarget.id, officerA, {
      status: ComplaintStatus.IN_PROGRESS,
    });
    await updateComplaintStatusService(closeTarget.id, officerA, {
      status: ComplaintStatus.RESOLVED,
      resolutionNote: "Resolution completed before close authorization testing.",
    });

    await assertServiceError(closeComplaintService(closeTarget.id, stateAdminB), 403);
    await closeComplaintService(closeTarget.id, stateAdminA);

    const closeAuditLog = await prisma.auditLog.findFirst({
      where: {
        actorId: stateAdminA,
        entityId: closeTarget.id,
        action: "COMPLAINT_CLOSED",
      },
    });
    assert.deepEqual(closeAuditLog?.metadata, {
      from: ComplaintStatus.RESOLVED,
      to: ComplaintStatus.CLOSED,
    });

    const closeNotification = await prisma.notification.findFirst({
      where: {
        userId: citizenA,
        complaintId: closeTarget.id,
        type: "COMPLAINT_CLOSED",
      },
    });
    assert.equal(closeNotification?.isRead, false);

    await assertServiceError(
      assignComplaintService(closeTarget.id, stateAdminA, { officerId: officerA }),
      400
    );

    const rejectTarget = await createComplaintService(citizenA, RoleType.CITIZEN, {
      title: "Complaint rejection security test",
      description: "This complaint verifies scoped administrator rejection behavior.",
      departmentId: branchA.departmentId,
    });
    branchA.complaintIds.push(rejectTarget.id);

    await assertServiceError(
      rejectComplaintService(rejectTarget.id, stateAdminB, "This rejection is outside scope."),
      403
    );
    await rejectComplaintService(
      rejectTarget.id,
      stateAdminA,
      "The complaint is outside the department's service mandate."
    );

    const rejectedComplaint = await prisma.complaint.findUniqueOrThrow({
      where: { id: rejectTarget.id },
      select: { status: true },
    });
    assert.equal(rejectedComplaint.status, ComplaintStatus.REJECTED);

    const rejectionAuditLog = await prisma.auditLog.findFirst({
      where: {
        actorId: stateAdminA,
        entityId: rejectTarget.id,
        action: "COMPLAINT_REJECTED",
      },
    });
    assert.equal(rejectionAuditLog?.entityType, "COMPLAINT");
  } finally {
    const complaintIds = [...(branchA?.complaintIds ?? []), ...(branchB?.complaintIds ?? [])];
    if (complaintIds.length > 0) {
      await prisma.complaint.deleteMany({ where: { id: { in: complaintIds } } });
    }

    const userIds = [...(branchA?.userIds ?? []), ...(branchB?.userIds ?? [])];
    if (userIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }

    for (const branch of [branchB, branchA]) {
      if (!branch) continue;
      await prisma.department.delete({ where: { id: branch.departmentId } });
      await prisma.municipality.delete({ where: { id: branch.municipalityId } });
      await prisma.district.delete({ where: { id: branch.districtId } });
      await prisma.state.delete({ where: { id: branch.stateId } });
    }
  }
});
