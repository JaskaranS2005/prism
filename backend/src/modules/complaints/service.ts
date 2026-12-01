import ApiError from "../../utils/ApiError.js";
import { AdministrativeScope, hasScopeAccess } from "../administration/scope.js";
import {
  assignComplaint,
  createComplaint,
  disputeComplaint,
  reopenComplaint,
  rejectComplaint,
  findComplaintById,
  findComplaintsByUserId,
  findDepartmentById,
  findUserById,
  closeComplaint,
  updateComplaintPriority,
  updateComplaintStatus,
  getComplaintStatusHistory,
  findManagedComplaints,
  findAssignedComplaints,
  listActiveDepartments,
  COMPLAINT_PRIORITY_CONFLICT,
  COMPLAINT_STATE_CONFLICT,
} from "./repository.js";
import {
  AssignComplaintInput,
  CreateComplaintInput,
  DisputeComplaintInput,
  UpdateComplaintStatusInput,
  ReopenComplaintInput,
} from "./types.js";
import {
  ComplaintPriority,
  ComplaintStatus,
  Prisma,
  RoleType,
} from "../../generated/prisma/client.js";
import { z } from "zod";
import {
  assignComplaintSchema,
  complaintHistoryQuerySchema,
  managedComplaintsQuerySchema,
  myComplaintsQuerySchema,
  activeDepartmentsQuerySchema,
  createComplaintSchema,
  disputeComplaintSchema,
  rejectComplaintSchema,
  reopenComplaintSchema,
  updateComplaintPrioritySchema,
  updateComplaintStatusSchema,
} from "./validation.js";
import { UpdateComplaintPriorityInput } from "./types.js";

export function buildManagedComplaintScopeFilter(
  role: RoleType,
  scope: AdministrativeScope | null | undefined
): Prisma.ComplaintWhereInput {
  if (role === RoleType.SUPER_ADMIN) {
    return {};
  }

  if (!scope) {
    throw new ApiError(403, "You do not have an administrative scope.");
  }

  switch (role) {
    case RoleType.STATE_ADMIN:
      if (!scope.stateId) {
        throw new ApiError(403, "You do not have a state scope.");
      }
      return { department: { municipality: { district: { stateId: scope.stateId } } } };
    case RoleType.DISTRICT_ADMIN:
      if (!scope.districtId) {
        throw new ApiError(403, "You do not have a district scope.");
      }
      return { department: { municipality: { districtId: scope.districtId } } };
    case RoleType.MUNICIPAL_ADMIN:
      if (!scope.municipalityId) {
        throw new ApiError(403, "You do not have a municipality scope.");
      }
      return { department: { municipalityId: scope.municipalityId } };
    case RoleType.DEPARTMENT_HEAD:
      if (!scope.departmentId) {
        throw new ApiError(403, "You do not have a department scope.");
      }
      return { departmentId: scope.departmentId };
    default:
      throw new ApiError(403, "You are not authorized to view managed complaints.");
  }
}

const complaintAdminRoles: RoleType[] = [
  RoleType.SUPER_ADMIN,
  RoleType.STATE_ADMIN,
  RoleType.DISTRICT_ADMIN,
  RoleType.MUNICIPAL_ADMIN,
  RoleType.DEPARTMENT_HEAD,
];

export function canViewComplaintInScope(
  role: RoleType,
  userScope: AdministrativeScope | null | undefined,
  resourceScope: AdministrativeScope
) {
  return complaintAdminRoles.includes(role) && hasScopeAccess(role, userScope, resourceScope);
}

export async function createComplaintService(
  userId: string,
  userRole: RoleType,
  data: CreateComplaintInput
) {
  if (userRole !== RoleType.CITIZEN) {
    throw new ApiError(403, "Only citizens can create complaints.");
  }

  createComplaintSchema.parse(data);

  const creator = await findUserById(userId);

  if (!creator || !creator.isActive || creator.role.name !== RoleType.CITIZEN) {
    throw new ApiError(403, "Only active citizens can create complaints.");
  }

  const department = await findDepartmentById(data.departmentId);

  if (
    !department ||
    !department.isActive ||
    !department.municipality?.isActive ||
    !department.municipality.district.isActive ||
    !department.municipality.district.state.isActive
  ) {
    throw new ApiError(404, "Department not found or inactive.");
  }

  const complaint = await createComplaint(userId, data);

  return complaint;
}

export async function getMyComplaintsService(
  userId: string,
  query: z.infer<typeof myComplaintsQuerySchema>
) {
  const requester = await findUserById(userId);

  if (!requester || !requester.isActive || requester.role.name !== RoleType.CITIZEN) {
    throw new ApiError(403, "Only active citizens can view their complaints.");
  }

  return findComplaintsByUserId(buildMyComplaintFilter(userId, query), query.page, query.pageSize);
}

export function buildMyComplaintFilter(
  userId: string,
  query: z.infer<typeof myComplaintsQuerySchema>
): Prisma.ComplaintWhereInput {
  return {
    createdById: userId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
  };
}

export async function getManagedComplaintsService(
  requesterId: string,
  role: RoleType,
  query: z.infer<typeof managedComplaintsQuerySchema>
) {
  const requester = await findUserById(requesterId);

  if (!requester || !requester.isActive || requester.role.name !== role) {
    throw new ApiError(403, "Only active administrators can view managed complaints.");
  }

  const requesterScope = requester.administrativeAssignment
    ? {
        stateId: requester.administrativeAssignment.stateId ?? undefined,
        districtId: requester.administrativeAssignment.districtId ?? undefined,
        municipalityId: requester.administrativeAssignment.municipalityId ?? undefined,
        departmentId: requester.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  return findManagedComplaints(
    buildManagedComplaintFilter(role, requesterScope, query),
    query.page,
    query.pageSize
  );
}

export function buildManagedComplaintFilter(
  role: RoleType,
  scope: AdministrativeScope | null | undefined,
  query: z.infer<typeof managedComplaintsQuerySchema>
): Prisma.ComplaintWhereInput {
  return {
    ...buildManagedComplaintScopeFilter(role, scope),
    ...(query.status ? { status: query.status } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
  };
}

export function buildAssignedComplaintFilter(
  userId: string,
  query: z.infer<typeof managedComplaintsQuerySchema>
): Prisma.ComplaintWhereInput {
  return {
    assignedOfficerId: userId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
  };
}

export function buildActiveDepartmentsFilter(
  query: z.infer<typeof activeDepartmentsQuerySchema>
): Prisma.DepartmentWhereInput {
  return {
    isActive: true,
    municipality: {
      is: {
        isActive: true,
        ...(query.municipalityId ? { id: query.municipalityId } : {}),
        district: {
          is: {
            isActive: true,
            ...(query.districtId ? { id: query.districtId } : {}),
            state: {
              is: {
                isActive: true,
                ...(query.stateId ? { id: query.stateId } : {}),
              },
            },
          },
        },
      },
    },
  };
}

export async function getActiveDepartmentsService(
  query: z.infer<typeof activeDepartmentsQuerySchema>
) {
  return listActiveDepartments(buildActiveDepartmentsFilter(query), query.page, query.pageSize);
}

export async function getAssignedComplaintsService(
  requesterId: string,
  query: z.infer<typeof managedComplaintsQuerySchema>
) {
  const requester = await findUserById(requesterId);
  if (!requester || !requester.isActive || requester.role.name !== RoleType.OFFICER) {
    throw new ApiError(403, "Only active officers can view assigned complaints.");
  }

  return findAssignedComplaints(
    requesterId,
    buildAssignedComplaintFilter(requesterId, query),
    query.page,
    query.pageSize
  );
}

export async function getComplaintByIdService(complaintId: string, userId: string) {
  const complaint = await findComplaintById(complaintId);

  if (!complaint) {
    throw new ApiError(404, "Complaint not found.");
  }

  const requester = await findUserById(userId);

  if (!requester || !requester.isActive) {
    throw new ApiError(403, "Inactive or unknown users cannot view complaints.");
  }

  if (complaint.createdById === userId && requester.role.name === RoleType.CITIZEN) {
    return complaint;
  }

  if (complaint.assignedOfficerId === userId && requester.role.name === RoleType.OFFICER) {
    return complaint;
  }

  const resourceScope = {
    stateId: complaint.department.municipality?.district.state.id,
    districtId: complaint.department.municipality?.districtId,
    municipalityId: complaint.department.municipalityId ?? undefined,
    departmentId: complaint.departmentId,
  };

  const requesterScope = requester.administrativeAssignment
    ? {
        stateId: requester.administrativeAssignment.stateId ?? undefined,
        districtId: requester.administrativeAssignment.districtId ?? undefined,
        municipalityId: requester.administrativeAssignment.municipalityId ?? undefined,
        departmentId: requester.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  if (canViewComplaintInScope(requester.role.name, requesterScope, resourceScope)) {
    return complaint;
  }

  throw new ApiError(403, "You are not authorized to view this complaint.");
}
export async function assignComplaintService(
  complaintId: string,
  userId: string,
  data: AssignComplaintInput
) {
  assignComplaintSchema.parse(data);

  const complaint = await findComplaintById(complaintId);

  if (!complaint) {
    throw new ApiError(404, "Complaint not found.");
  }

  if (!isComplaintAssignable(complaint.status)) {
    throw new ApiError(400, "Closed or rejected complaints cannot be assigned.");
  }

  const user = await findUserById(userId);

  if (!user || !user.isActive) {
    throw new ApiError(403, "Only active administrators can assign complaints.");
  }

  const allowedRoles: RoleType[] = [
    RoleType.SUPER_ADMIN,
    RoleType.STATE_ADMIN,
    RoleType.DISTRICT_ADMIN,
    RoleType.MUNICIPAL_ADMIN,
    RoleType.DEPARTMENT_HEAD,
  ];

  if (!allowedRoles.includes(user.role.name)) {
    throw new ApiError(403, "Only authorized administrators can assign complaints.");
  }

  const officer = await findUserById(data.officerId);

  if (!officer || !officer.isActive) {
    throw new ApiError(404, "Officer not found or inactive.");
  }

  if (officer.role.name !== RoleType.OFFICER) {
    throw new ApiError(400, "Selected user is not an officer.");
  }

  const complaintScope = {
    stateId: complaint.department.municipality?.district.state.id,
    districtId: complaint.department.municipality?.districtId,
    municipalityId: complaint.department.municipalityId ?? undefined,
    departmentId: complaint.departmentId,
  };

  const userScope = user.administrativeAssignment
    ? {
        stateId: user.administrativeAssignment.stateId ?? undefined,
        districtId: user.administrativeAssignment.districtId ?? undefined,
        municipalityId: user.administrativeAssignment.municipalityId ?? undefined,
        departmentId: user.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  if (!hasScopeAccess(user.role.name, userScope, complaintScope)) {
    throw new ApiError(
      403,
      "You are not authorized to assign complaints outside your administrative scope."
    );
  }

  const officerScope = officer.administrativeAssignment
    ? {
        stateId: officer.administrativeAssignment.stateId ?? undefined,
        districtId: officer.administrativeAssignment.districtId ?? undefined,
        municipalityId: officer.administrativeAssignment.municipalityId ?? undefined,
        departmentId: officer.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  if (!officerScope) {
    throw new ApiError(400, "Officer does not have an administrative assignment.");
  }

  if (!hasScopeAccess(user.role.name, userScope, officerScope)) {
    throw new ApiError(
      403,
      "You cannot assign a complaint to an officer outside your administrative scope."
    );
  }

  try {
    return await assignComplaint(complaintId, data.officerId, userId, complaint.status);
  } catch (error) {
    if (error instanceof Error && error.message === COMPLAINT_STATE_CONFLICT) {
      throw new ApiError(409, "Complaint status changed before this assignment was applied.");
    }

    throw error;
  }
}

const allowedTransitions: Partial<Record<ComplaintStatus, ComplaintStatus[]>> = {
  PENDING: [ComplaintStatus.UNDER_REVIEW],
  REOPENED: [ComplaintStatus.UNDER_REVIEW],
  UNDER_REVIEW: [ComplaintStatus.IN_PROGRESS],
  IN_PROGRESS: [ComplaintStatus.RESOLVED],
};

export function isAllowedComplaintStatusTransition(
  currentStatus: ComplaintStatus,
  nextStatus: ComplaintStatus
) {
  return allowedTransitions[currentStatus]?.includes(nextStatus) ?? false;
}

export function isComplaintAssignable(status: ComplaintStatus) {
  return status !== ComplaintStatus.CLOSED && status !== ComplaintStatus.REJECTED;
}

export function isComplaintRejectable(status: ComplaintStatus) {
  const rejectableStatuses: ComplaintStatus[] = [
    ComplaintStatus.PENDING,
    ComplaintStatus.UNDER_REVIEW,
    ComplaintStatus.IN_PROGRESS,
    ComplaintStatus.REOPENED,
  ];

  return rejectableStatuses.includes(status);
}

export function isComplaintPriorityMutable(status: ComplaintStatus) {
  return status !== ComplaintStatus.CLOSED && status !== ComplaintStatus.REJECTED;
}

export async function updateComplaintPriorityService(
  complaintId: string,
  userId: string,
  data: UpdateComplaintPriorityInput
) {
  updateComplaintPrioritySchema.parse(data);

  const complaint = await findComplaintById(complaintId);

  if (!complaint) {
    throw new ApiError(404, "Complaint not found.");
  }

  if (!isComplaintPriorityMutable(complaint.status)) {
    throw new ApiError(400, "Closed or rejected complaints cannot change priority.");
  }

  if (complaint.priority === data.priority) {
    throw new ApiError(400, "Complaint already has the requested priority.");
  }

  const user = await findUserById(userId);

  if (!user || !user.isActive || !complaintAdminRoles.includes(user.role.name)) {
    throw new ApiError(403, "Only active administrators can change complaint priority.");
  }

  const resourceScope = {
    stateId: complaint.department.municipality?.district.state.id,
    districtId: complaint.department.municipality?.districtId,
    municipalityId: complaint.department.municipalityId ?? undefined,
    departmentId: complaint.departmentId,
  };
  const userScope = user.administrativeAssignment
    ? {
        stateId: user.administrativeAssignment.stateId ?? undefined,
        districtId: user.administrativeAssignment.districtId ?? undefined,
        municipalityId: user.administrativeAssignment.municipalityId ?? undefined,
        departmentId: user.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  if (!hasScopeAccess(user.role.name, userScope, resourceScope)) {
    throw new ApiError(
      403,
      "You are not authorized to change priority outside your administrative scope."
    );
  }

  try {
    return await updateComplaintPriority(
      complaintId,
      complaint.priority as ComplaintPriority,
      data.priority,
      complaint.status,
      userId
    );
  } catch (error) {
    if (error instanceof Error && error.message === COMPLAINT_PRIORITY_CONFLICT) {
      throw new ApiError(409, "Complaint priority changed before this update was applied.");
    }
    throw error;
  }
}

export async function updateComplaintStatusService(
  complaintId: string,
  userId: string,
  data: UpdateComplaintStatusInput
) {
  updateComplaintStatusSchema.parse(data);

  const complaint = await findComplaintById(complaintId);

  if (!complaint) {
    throw new ApiError(404, "Complaint not found.");
  }

  if (!complaint.assignedOfficerId) {
    throw new ApiError(400, "Complaint has not been assigned to an officer.");
  }

  if (complaint.assignedOfficerId !== userId) {
    throw new ApiError(403, "Only the assigned officer can update the complaint status.");
  }

  const actor = await findUserById(userId);

  if (!actor || !actor.isActive || actor.role.name !== RoleType.OFFICER) {
    throw new ApiError(403, "Only an active officer can update the complaint status.");
  }

  if (!isAllowedComplaintStatusTransition(complaint.status, data.status)) {
    throw new ApiError(400, `Invalid status transition: ${complaint.status} → ${data.status}`);
  }

  try {
    return await updateComplaintStatus(
      complaintId,
      complaint.status,
      data.status,
      userId,
      data.resolutionNote,
      userId
    );
  } catch (error) {
    if (error instanceof Error && error.message === "COMPLAINT_STATUS_CONFLICT") {
      throw new ApiError(409, "Complaint status changed before this update was applied.");
    }

    throw error;
  }
}
export async function disputeComplaintService(
  complaintId: string,
  userId: string,
  data: DisputeComplaintInput
) {
  disputeComplaintSchema.parse(data);

  const complaint = await findComplaintById(complaintId);

  if (!complaint) {
    throw new ApiError(404, "Complaint not found.");
  }

  if (complaint.createdById !== userId) {
    throw new ApiError(403, "Only the citizen who created the complaint can dispute it.");
  }

  const actor = await findUserById(userId);

  if (!actor || !actor.isActive || actor.role.name !== RoleType.CITIZEN) {
    throw new ApiError(403, "Only an active citizen can dispute a complaint.");
  }

  if (complaint.status !== ComplaintStatus.RESOLVED) {
    throw new ApiError(400, "Only a resolved complaint can be disputed.");
  }

  try {
    return await disputeComplaint(complaintId, complaint.status, userId, data.reason);
  } catch (error) {
    rethrowComplaintStateConflict(error);
  }
}
export async function reopenComplaintService(
  complaintId: string,
  userId: string,
  data: ReopenComplaintInput
) {
  reopenComplaintSchema.parse(data);

  const complaint = await findComplaintById(complaintId);

  if (!complaint) {
    throw new ApiError(404, "Complaint not found.");
  }

  if (!complaint.assignedOfficerId) {
    throw new ApiError(400, "Complaint has no assigned officer.");
  }

  if (complaint.assignedOfficerId !== userId) {
    throw new ApiError(403, "Only the assigned officer can reopen the complaint.");
  }

  const actor = await findUserById(userId);

  if (!actor || !actor.isActive || actor.role.name !== RoleType.OFFICER) {
    throw new ApiError(403, "Only an active officer can reopen the complaint.");
  }

  if (complaint.status !== ComplaintStatus.DISPUTED) {
    throw new ApiError(400, "Only a disputed complaint can be reopened.");
  }

  try {
    return await reopenComplaint(complaintId, complaint.status, userId, data.reason, userId);
  } catch (error) {
    rethrowComplaintStateConflict(error);
  }
}

function rethrowComplaintStateConflict(error: unknown): never {
  if (error instanceof Error && error.message === COMPLAINT_STATE_CONFLICT) {
    throw new ApiError(409, "Complaint status changed before this update was applied.");
  }

  throw error;
}

export async function closeComplaintService(complaintId: string, userId: string) {
  const complaint = await findComplaintById(complaintId);

  if (!complaint) {
    throw new ApiError(404, "Complaint not found.");
  }

  if (complaint.status !== ComplaintStatus.RESOLVED) {
    throw new ApiError(400, "Only a resolved complaint can be closed.");
  }

  const user = await findUserById(userId);

  if (!user || !user.isActive) {
    throw new ApiError(403, "Only active administrators can close complaints.");
  }

  const allowedRoles: RoleType[] = [
    RoleType.SUPER_ADMIN,
    RoleType.STATE_ADMIN,
    RoleType.DISTRICT_ADMIN,
    RoleType.MUNICIPAL_ADMIN,
    RoleType.DEPARTMENT_HEAD,
  ];

  if (!allowedRoles.includes(user.role.name)) {
    throw new ApiError(403, "Only authorized administrators can close a complaint.");
  }

  const resourceScope = {
    stateId: complaint.department.municipality?.district.state.id,
    districtId: complaint.department.municipality?.districtId,
    municipalityId: complaint.department.municipalityId ?? undefined,
    departmentId: complaint.departmentId,
  };

  const userScope = user.administrativeAssignment
    ? {
        stateId: user.administrativeAssignment.stateId ?? undefined,
        districtId: user.administrativeAssignment.districtId ?? undefined,
        municipalityId: user.administrativeAssignment.municipalityId ?? undefined,
        departmentId: user.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  if (!hasScopeAccess(user.role.name, userScope, resourceScope)) {
    throw new ApiError(
      403,
      "You are not authorized to close a complaint outside your administrative scope."
    );
  }

  try {
    return await closeComplaint(complaintId, complaint.status, userId);
  } catch (error) {
    rethrowComplaintStateConflict(error);
  }
}

export async function rejectComplaintService(complaintId: string, userId: string, reason: string) {
  rejectComplaintSchema.parse({ reason });

  const complaint = await findComplaintById(complaintId);

  if (!complaint) {
    throw new ApiError(404, "Complaint not found.");
  }

  if (!isComplaintRejectable(complaint.status)) {
    throw new ApiError(400, "This complaint cannot be rejected in its current state.");
  }

  const user = await findUserById(userId);

  if (!user || !user.isActive) {
    throw new ApiError(403, "Only active administrators can reject complaints.");
  }

  if (!complaintAdminRoles.includes(user.role.name)) {
    throw new ApiError(403, "Only authorized administrators can reject a complaint.");
  }

  const resourceScope = {
    stateId: complaint.department.municipality?.district.state.id,
    districtId: complaint.department.municipality?.districtId,
    municipalityId: complaint.department.municipalityId ?? undefined,
    departmentId: complaint.departmentId,
  };

  const userScope = user.administrativeAssignment
    ? {
        stateId: user.administrativeAssignment.stateId ?? undefined,
        districtId: user.administrativeAssignment.districtId ?? undefined,
        municipalityId: user.administrativeAssignment.municipalityId ?? undefined,
        departmentId: user.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  if (!hasScopeAccess(user.role.name, userScope, resourceScope)) {
    throw new ApiError(
      403,
      "You are not authorized to reject a complaint outside your administrative scope."
    );
  }

  try {
    return await rejectComplaint(complaintId, complaint.status, userId, reason);
  } catch (error) {
    rethrowComplaintStateConflict(error);
  }
}

export async function getComplaintStatusHistoryService(
  complaintId: string,
  userId: string,
  query: z.infer<typeof complaintHistoryQuerySchema>
) {
  const complaint = await findComplaintById(complaintId);

  if (!complaint) {
    throw new ApiError(404, "Complaint not found.");
  }

  const user = await findUserById(userId);

  if (!user || !user.isActive) {
    throw new ApiError(403, "Only active users can view complaint history.");
  }

  const allowedAdminRoles: RoleType[] = [
    RoleType.SUPER_ADMIN,
    RoleType.STATE_ADMIN,
    RoleType.DISTRICT_ADMIN,
    RoleType.MUNICIPAL_ADMIN,
    RoleType.DEPARTMENT_HEAD,
  ];

  const isCitizen = complaint.createdById === userId && user.role.name === RoleType.CITIZEN;
  const isAssignedOfficer =
    complaint.assignedOfficerId === userId && user.role.name === RoleType.OFFICER;
  const isAdmin = allowedAdminRoles.includes(user.role.name);

  if (isCitizen || isAssignedOfficer) {
    return getComplaintStatusHistory(complaintId, query.page, query.pageSize);
  }

  if (!isAdmin) {
    throw new ApiError(403, "You are not authorized to view this complaint history.");
  }

  const resourceScope = {
    stateId: complaint.department.municipality?.district.state.id,
    districtId: complaint.department.municipality?.districtId,
    municipalityId: complaint.department.municipalityId ?? undefined,
    departmentId: complaint.departmentId,
  };

  const userScope = user.administrativeAssignment
    ? {
        stateId: user.administrativeAssignment.stateId ?? undefined,
        districtId: user.administrativeAssignment.districtId ?? undefined,
        municipalityId: user.administrativeAssignment.municipalityId ?? undefined,
        departmentId: user.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  if (!hasScopeAccess(user.role.name, userScope, resourceScope)) {
    throw new ApiError(
      403,
      "You are not authorized to view this complaint history outside your administrative scope."
    );
  }

  return getComplaintStatusHistory(complaintId, query.page, query.pageSize);
}
