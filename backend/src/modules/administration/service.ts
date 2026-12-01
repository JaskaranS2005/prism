import { Prisma, RoleType } from "../../generated/prisma/client.js";
import { z } from "zod";
import ApiError from "../../utils/ApiError.js";
import { hashPassword } from "../../utils/password.js";
import { AdministrativeScope, hasScopeAccess } from "./scope.js";

import {
  createGovernmentUser,
  findDepartmentById,
  findDistrictById,
  findGovernmentUserById,
  findMunicipalityById,
  findRoleByName,
  findStateById,
  findUserByEmail,
  findUserByPhone,
  findAdministrativeHierarchy,
  listGovernmentUsers,
  listAuditLogs,
  updateGovernmentUserStatus,
} from "./repository.js";

import { CreateGovernmentUserInput } from "./types.js";
import { auditLogsQuerySchema, governmentUsersQuerySchema } from "./validation.js";

export type AdministrativeHierarchyFilters = {
  state: Prisma.StateWhereInput;
  district: Prisma.DistrictWhereInput;
  municipality: Prisma.MunicipalityWhereInput;
  department: Prisma.DepartmentWhereInput;
};

export function buildAdministrativeHierarchyFilters(
  role: RoleType,
  scope: AdministrativeScope | null | undefined
): AdministrativeHierarchyFilters {
  const active = { isActive: true };

  if (role === RoleType.SUPER_ADMIN) {
    return { state: active, district: active, municipality: active, department: active };
  }

  if (!scope) {
    throw new ApiError(403, "You do not have an administrative scope.");
  }

  if (role === RoleType.STATE_ADMIN) {
    if (!scope.stateId) {
      throw new ApiError(403, "You do not have a state scope.");
    }

    return {
      state: { ...active, id: scope.stateId },
      district: active,
      municipality: active,
      department: active,
    };
  }

  if (role === RoleType.DISTRICT_ADMIN) {
    if (!scope.districtId) {
      throw new ApiError(403, "You do not have a district scope.");
    }

    return {
      state: { ...active, districts: { some: { id: scope.districtId, ...active } } },
      district: { ...active, id: scope.districtId },
      municipality: active,
      department: active,
    };
  }

  if (role === RoleType.MUNICIPAL_ADMIN) {
    if (!scope.municipalityId) {
      throw new ApiError(403, "You do not have a municipality scope.");
    }

    return {
      state: {
        ...active,
        districts: {
          some: {
            ...active,
            municipalities: { some: { id: scope.municipalityId, ...active } },
          },
        },
      },
      district: {
        ...active,
        municipalities: { some: { id: scope.municipalityId, ...active } },
      },
      municipality: { ...active, id: scope.municipalityId },
      department: active,
    };
  }

  if (role === RoleType.DEPARTMENT_HEAD) {
    if (!scope.departmentId) {
      throw new ApiError(403, "You do not have a department scope.");
    }

    return {
      state: {
        ...active,
        districts: {
          some: {
            ...active,
            municipalities: {
              some: {
                ...active,
                departments: { some: { id: scope.departmentId, ...active } },
              },
            },
          },
        },
      },
      district: {
        ...active,
        municipalities: {
          some: {
            ...active,
            departments: { some: { id: scope.departmentId, ...active } },
          },
        },
      },
      municipality: {
        ...active,
        departments: { some: { id: scope.departmentId, ...active } },
      },
      department: { ...active, id: scope.departmentId },
    };
  }

  throw new ApiError(403, "You are not authorized to view the administrative hierarchy.");
}

export async function getAdministrativeHierarchyService(requesterId: string, role: RoleType) {
  const requester = await findGovernmentUserById(requesterId);

  if (!requester || !requester.isActive || requester.role.name !== role) {
    throw new ApiError(403, "Only active government users can view the administrative hierarchy.");
  }

  const requesterScope = requester.administrativeAssignment
    ? {
        stateId: requester.administrativeAssignment.stateId ?? undefined,
        districtId: requester.administrativeAssignment.districtId ?? undefined,
        municipalityId: requester.administrativeAssignment.municipalityId ?? undefined,
        departmentId: requester.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  return findAdministrativeHierarchy(buildAdministrativeHierarchyFilters(role, requesterScope));
}

const allowedChildRoles: Partial<Record<RoleType, RoleType>> = {
  SUPER_ADMIN: RoleType.STATE_ADMIN,
  STATE_ADMIN: RoleType.DISTRICT_ADMIN,
  DISTRICT_ADMIN: RoleType.MUNICIPAL_ADMIN,
  MUNICIPAL_ADMIN: RoleType.DEPARTMENT_HEAD,
  DEPARTMENT_HEAD: RoleType.OFFICER,
};

const governmentUserFilter: Prisma.UserWhereInput = {
  role: {
    name: {
      not: RoleType.CITIZEN,
    },
  },
};

export function buildGovernmentUserScopeFilter(
  role: RoleType,
  scope: AdministrativeScope | null | undefined
): Prisma.UserWhereInput {
  if (role === RoleType.SUPER_ADMIN) {
    return governmentUserFilter;
  }

  if (!scope) {
    throw new ApiError(403, "You do not have an administrative scope.");
  }

  switch (role) {
    case RoleType.STATE_ADMIN:
      if (!scope.stateId) {
        throw new ApiError(403, "You do not have a state scope.");
      }
      return {
        ...governmentUserFilter,
        administrativeAssignment: { is: { stateId: scope.stateId } },
      };
    case RoleType.DISTRICT_ADMIN:
      if (!scope.districtId) {
        throw new ApiError(403, "You do not have a district scope.");
      }
      return {
        ...governmentUserFilter,
        administrativeAssignment: { is: { districtId: scope.districtId } },
      };
    case RoleType.MUNICIPAL_ADMIN:
      if (!scope.municipalityId) {
        throw new ApiError(403, "You do not have a municipality scope.");
      }
      return {
        ...governmentUserFilter,
        administrativeAssignment: { is: { municipalityId: scope.municipalityId } },
      };
    case RoleType.DEPARTMENT_HEAD:
      if (!scope.departmentId) {
        throw new ApiError(403, "You do not have a department scope.");
      }
      return {
        ...governmentUserFilter,
        administrativeAssignment: { is: { departmentId: scope.departmentId } },
      };
    default:
      throw new ApiError(403, "You are not authorized to list government users.");
  }
}

export async function listGovernmentUsersService(
  requesterId: string,
  role: RoleType,
  query: z.infer<typeof governmentUsersQuerySchema>
) {
  const requester = await findGovernmentUserById(requesterId);

  if (!requester || !requester.isActive || requester.role.name !== role) {
    throw new ApiError(403, "Only active government users can list government users.");
  }

  const requesterScope = requester.administrativeAssignment
    ? {
        stateId: requester.administrativeAssignment.stateId ?? undefined,
        districtId: requester.administrativeAssignment.districtId ?? undefined,
        municipalityId: requester.administrativeAssignment.municipalityId ?? undefined,
        departmentId: requester.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  return listGovernmentUsers(
    buildGovernmentUserListFilter(role, requesterScope, query),
    query.page,
    query.pageSize
  );
}

export function buildGovernmentUserListFilter(
  role: RoleType,
  scope: AdministrativeScope | null | undefined,
  query: z.infer<typeof governmentUsersQuerySchema>
): Prisma.UserWhereInput {
  const scopeFilter = buildGovernmentUserScopeFilter(role, scope);

  return {
    AND: [
      scopeFilter,
      ...(query.role ? [{ role: { name: query.role as RoleType } }] : []),
      ...(query.isActive === undefined ? [] : [{ isActive: query.isActive }]),
    ],
  };
}

export async function getGovernmentUserService(
  requesterId: string,
  role: RoleType,
  userId: string
) {
  const requester = await findGovernmentUserById(requesterId);

  if (!requester || !requester.isActive || requester.role.name !== role) {
    throw new ApiError(403, "Only active government users can view government users.");
  }

  const user = await findGovernmentUserById(userId);

  if (!user || user.role.name === RoleType.CITIZEN) {
    throw new ApiError(404, "Government user not found.");
  }

  const userScope = user.administrativeAssignment
    ? {
        stateId: user.administrativeAssignment.stateId ?? undefined,
        districtId: user.administrativeAssignment.districtId ?? undefined,
        municipalityId: user.administrativeAssignment.municipalityId ?? undefined,
        departmentId: user.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  const verifiedRequesterScope = requester.administrativeAssignment
    ? {
        stateId: requester.administrativeAssignment.stateId ?? undefined,
        districtId: requester.administrativeAssignment.districtId ?? undefined,
        municipalityId: requester.administrativeAssignment.municipalityId ?? undefined,
        departmentId: requester.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  if (!hasScopeAccess(role, verifiedRequesterScope, userScope ?? {})) {
    throw new ApiError(403, "You are not authorized to view this government user.");
  }

  return user;
}

export async function listAuditLogsService(
  requesterId: string,
  role: RoleType,
  query: z.infer<typeof auditLogsQuerySchema>
) {
  if (role !== RoleType.SUPER_ADMIN) {
    throw new ApiError(403, "Only super administrators can view audit logs.");
  }

  const requester = await findGovernmentUserById(requesterId);

  if (!requester || !requester.isActive || requester.role.name !== RoleType.SUPER_ADMIN) {
    throw new ApiError(403, "Only active super administrators can view audit logs.");
  }

  return listAuditLogs(
    {
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
    },
    query.page,
    query.pageSize
  );
}

export async function updateGovernmentUserStatusService(
  requesterId: string,
  requesterRole: RoleType,
  targetUserId: string,
  isActive: boolean
) {
  if (requesterId === targetUserId) {
    throw new ApiError(400, "You cannot change your own account status.");
  }

  const requester = await findGovernmentUserById(requesterId);

  if (!requester || !requester.isActive || requester.role.name !== requesterRole) {
    throw new ApiError(403, "Only active government users can manage user status.");
  }

  const verifiedRequesterScope = requester.administrativeAssignment
    ? {
        stateId: requester.administrativeAssignment.stateId ?? undefined,
        districtId: requester.administrativeAssignment.districtId ?? undefined,
        municipalityId: requester.administrativeAssignment.municipalityId ?? undefined,
        departmentId: requester.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  const targetUser = await findGovernmentUserById(targetUserId);

  if (!targetUser || targetUser.role.name === RoleType.CITIZEN) {
    throw new ApiError(404, "Government user not found.");
  }

  const targetScope = targetUser.administrativeAssignment
    ? {
        stateId: targetUser.administrativeAssignment.stateId ?? undefined,
        districtId: targetUser.administrativeAssignment.districtId ?? undefined,
        municipalityId: targetUser.administrativeAssignment.municipalityId ?? undefined,
        departmentId: targetUser.administrativeAssignment.departmentId ?? undefined,
      }
    : undefined;

  if (!hasScopeAccess(requesterRole, verifiedRequesterScope, targetScope ?? {})) {
    throw new ApiError(403, "You are not authorized to manage this government user.");
  }

  return updateGovernmentUserStatus(targetUserId, isActive, requesterId);
}

export async function createGovernmentUserService(
  creatorId: string,
  creatorRole: RoleType,
  data: CreateGovernmentUserInput
) {
  const requestedRole = data.role as RoleType;

  const expectedChildRole = allowedChildRoles[creatorRole];

  if (!expectedChildRole) {
    throw new ApiError(403, "You are not authorized to create government users.");
  }

  if (requestedRole !== expectedChildRole) {
    throw new ApiError(403, `You can only create ${expectedChildRole} users.`);
  }

  const creator = await findGovernmentUserById(creatorId);

  if (!creator || !creator.isActive || creator.role.name !== creatorRole) {
    throw new ApiError(403, "Only active government users can create government users.");
  }

  const verifiedCreatorScope = creator.administrativeAssignment
    ? {
        stateId: creator.administrativeAssignment.stateId ?? undefined,
        districtId: creator.administrativeAssignment.districtId ?? undefined,
        municipalityId: creator.administrativeAssignment.municipalityId ?? undefined,
        departmentId: creator.administrativeAssignment.departmentId ?? undefined,
      }
    : null;

  const existingEmail = await findUserByEmail(data.email);

  if (existingEmail) {
    throw new ApiError(409, "Email already exists.");
  }

  const existingPhone = await findUserByPhone(data.phone);

  if (existingPhone) {
    throw new ApiError(409, "Phone number already exists.");
  }

  const role = await findRoleByName(requestedRole);

  if (!role) {
    throw new ApiError(500, "Requested role does not exist.");
  }

  if (requestedRole === RoleType.STATE_ADMIN) {
    if (!data.stateId) {
      throw new ApiError(400, "State is required for a state administrator.");
    }

    const state = await findStateById(data.stateId);

    if (!state || !state.isActive) {
      throw new ApiError(404, "State not found or inactive.");
    }
  }

  if (requestedRole === RoleType.DISTRICT_ADMIN) {
    if (!data.stateId || !data.districtId) {
      throw new ApiError(400, "State and district are required for a district administrator.");
    }

    const district = await findDistrictById(data.districtId);

    if (!district || !district.isActive) {
      throw new ApiError(404, "District not found or inactive.");
    }

    const state = await findStateById(data.stateId);

    if (!state || !state.isActive) {
      throw new ApiError(404, "State not found or inactive.");
    }

    if (district.stateId !== data.stateId) {
      throw new ApiError(400, "District does not belong to the selected state.");
    }

    if (creatorRole === RoleType.STATE_ADMIN) {
      if (verifiedCreatorScope?.stateId !== data.stateId) {
        throw new ApiError(
          403,
          "You can only create district administrators within your assigned state."
        );
      }
    }
  }

  if (requestedRole === RoleType.MUNICIPAL_ADMIN) {
    if (!data.stateId || !data.districtId || !data.municipalityId) {
      throw new ApiError(
        400,
        "State, district, and municipality are required for a municipal administrator."
      );
    }

    const municipality = await findMunicipalityById(data.municipalityId);

    if (!municipality || !municipality.isActive) {
      throw new ApiError(404, "Municipality not found or inactive.");
    }

    if (municipality.districtId !== data.districtId) {
      throw new ApiError(400, "Municipality does not belong to the selected district.");
    }

    const district = await findDistrictById(data.districtId);
    const state = await findStateById(data.stateId);

    if (!district || !district.isActive || !state || !state.isActive) {
      throw new ApiError(404, "Administrative hierarchy contains an inactive entity.");
    }

    if (district.stateId !== data.stateId) {
      throw new ApiError(400, "District does not belong to the selected state.");
    }

    if (creatorRole === RoleType.DISTRICT_ADMIN) {
      if (verifiedCreatorScope?.districtId !== data.districtId) {
        throw new ApiError(
          403,
          "You can only create municipal administrators within your assigned district."
        );
      }
    }
  }

  if (requestedRole === RoleType.DEPARTMENT_HEAD) {
    if (!data.stateId || !data.districtId || !data.municipalityId || !data.departmentId) {
      throw new ApiError(
        400,
        "State, district, municipality, and department are required for a department head."
      );
    }

    const department = await findDepartmentById(data.departmentId);

    if (!department || !department.isActive) {
      throw new ApiError(404, "Department not found or inactive.");
    }

    if (department.municipalityId !== data.municipalityId) {
      throw new ApiError(400, "Department does not belong to the selected municipality.");
    }

    const municipality = await findMunicipalityById(data.municipalityId);
    const district = await findDistrictById(data.districtId);
    const state = await findStateById(data.stateId);

    if (
      !municipality ||
      !municipality.isActive ||
      !district ||
      !district.isActive ||
      !state ||
      !state.isActive
    ) {
      throw new ApiError(404, "Administrative hierarchy contains an inactive entity.");
    }

    if (municipality.districtId !== data.districtId) {
      throw new ApiError(400, "Municipality does not belong to the selected district.");
    }

    if (district.stateId !== data.stateId) {
      throw new ApiError(400, "District does not belong to the selected state.");
    }

    if (creatorRole === RoleType.MUNICIPAL_ADMIN) {
      if (verifiedCreatorScope?.municipalityId !== data.municipalityId) {
        throw new ApiError(
          403,
          "You can only create department heads within your assigned municipality."
        );
      }
    }
  }

  if (requestedRole === RoleType.OFFICER) {
    if (!data.stateId || !data.districtId || !data.municipalityId || !data.departmentId) {
      throw new ApiError(400, "Complete administrative scope is required for an officer.");
    }

    const department = await findDepartmentById(data.departmentId);

    if (!department || !department.isActive) {
      throw new ApiError(404, "Department not found or inactive.");
    }

    if (department.municipalityId !== data.municipalityId) {
      throw new ApiError(400, "Department does not belong to the selected municipality.");
    }

    const municipality = await findMunicipalityById(data.municipalityId);
    const district = await findDistrictById(data.districtId);
    const state = await findStateById(data.stateId);

    if (
      !municipality ||
      !municipality.isActive ||
      !district ||
      !district.isActive ||
      !state ||
      !state.isActive
    ) {
      throw new ApiError(404, "Administrative hierarchy contains an inactive entity.");
    }

    if (municipality.districtId !== data.districtId) {
      throw new ApiError(400, "Municipality does not belong to the selected district.");
    }

    if (district.stateId !== data.stateId) {
      throw new ApiError(400, "District does not belong to the selected state.");
    }

    if (creatorRole === RoleType.DEPARTMENT_HEAD) {
      if (verifiedCreatorScope?.departmentId !== data.departmentId) {
        throw new ApiError(403, "You can only create officers within your assigned department.");
      }
    }
  }

  const passwordHash = await hashPassword(data.password);

  return createGovernmentUser({
    creatorId,
    fullName: data.fullName,
    email: data.email,
    phone: data.phone,
    passwordHash,
    roleId: role.id,
    stateId: data.stateId,
    districtId: data.districtId,
    municipalityId: data.municipalityId,
    departmentId: data.departmentId,
  });
}
