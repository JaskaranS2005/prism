import { prisma } from "../../lib/prisma.js";
import { Prisma, RoleType } from "../../generated/prisma/client.js";

export async function findRoleByName(roleName: RoleType) {
  return prisma.role.findUnique({
    where: {
      name: roleName,
    },
  });
}

export async function listGovernmentUsers(
  where: Prisma.UserWhereInput,
  page: number,
  pageSize: number
) {
  const [items, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        isActive: true,
        isVerified: true,
        createdAt: true,
        updatedAt: true,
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
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }),
    prisma.user.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
  };
}

export async function listAuditLogs(
  where: Prisma.AuditLogWhereInput,
  page: number,
  pageSize: number
) {
  const [items, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        metadata: true,
        createdAt: true,
        actor: {
          select: {
            id: true,
            fullName: true,
            email: true,
            role: { select: { name: true } },
          },
        },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    },
  };
}

export type AdministrativeHierarchyFilters = {
  state: Prisma.StateWhereInput;
  district: Prisma.DistrictWhereInput;
  municipality: Prisma.MunicipalityWhereInput;
  department: Prisma.DepartmentWhereInput;
};

export async function findAdministrativeHierarchy(filters: AdministrativeHierarchyFilters) {
  return prisma.state.findMany({
    where: filters.state,
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      code: true,
      districts: {
        where: filters.district,
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          municipalities: {
            where: filters.municipality,
            orderBy: { name: "asc" },
            select: {
              id: true,
              name: true,
              departments: {
                where: filters.department,
                orderBy: { name: "asc" },
                select: {
                  id: true,
                  name: true,
                  description: true,
                },
              },
            },
          },
        },
      },
    },
  });
}

export async function findGovernmentUserById(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      isActive: true,
      isVerified: true,
      createdAt: true,
      updatedAt: true,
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

export async function updateGovernmentUserStatus(
  userId: string,
  isActive: boolean,
  actorId: string
) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: { isActive },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        isActive: true,
        isVerified: true,
        createdAt: true,
        updatedAt: true,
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

    if (!isActive) {
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    await tx.auditLog.create({
      data: {
        actorId,
        action: "GOVERNMENT_USER_STATUS_CHANGED",
        entityType: "USER",
        entityId: userId,
        metadata: { isActive },
      },
    });

    return user;
  });
}

export async function findUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: { email },
  });
}

export async function findUserByPhone(phone: string) {
  return prisma.user.findUnique({
    where: { phone },
  });
}

export async function findStateById(stateId: string) {
  return prisma.state.findUnique({
    where: { id: stateId },
  });
}

export async function findDistrictById(districtId: string) {
  return prisma.district.findUnique({
    where: { id: districtId },
  });
}

export async function findMunicipalityById(municipalityId: string) {
  return prisma.municipality.findUnique({
    where: { id: municipalityId },
  });
}

export async function findDepartmentById(departmentId: string) {
  return prisma.department.findUnique({
    where: { id: departmentId },
  });
}

export async function createGovernmentUser(data: {
  creatorId: string;
  fullName: string;
  email: string;
  phone: string;
  passwordHash: string;
  roleId: string;
  stateId?: string;
  districtId?: string;
  municipalityId?: string;
  departmentId?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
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

    await tx.administrativeAssignment.create({
      data: {
        userId: user.id,
        stateId: data.stateId,
        districtId: data.districtId,
        municipalityId: data.municipalityId,
        departmentId: data.departmentId,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: data.creatorId,
        action: "GOVERNMENT_USER_CREATED",
        entityType: "USER",
        entityId: user.id,
        metadata: {
          role: user.role.name,
          stateId: data.stateId,
          districtId: data.districtId,
          municipalityId: data.municipalityId,
          departmentId: data.departmentId,
        },
      },
    });

    return user;
  });
}
