import { ComplaintPriority, ComplaintStatus, Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { CreateComplaintInput } from "./types.js";

export async function createComplaint(userId: string, data: CreateComplaintInput) {
  return prisma.$transaction(async (tx) => {
    const complaint = await tx.complaint.create({
      data: {
        title: data.title,
        description: data.description,

        status: ComplaintStatus.PENDING,
        priority: ComplaintPriority.MEDIUM,

        createdById: userId,
        departmentId: data.departmentId,
      },
      include: {
        department: true,
        createdBy: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });

    await tx.complaintStatusHistory.create({
      data: {
        complaintId: complaint.id,
        status: ComplaintStatus.PENDING,
        changedById: userId,
        cycleNumber: 1,
        reason: "Complaint created.",
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "COMPLAINT_CREATED",
        entityType: "COMPLAINT",
        entityId: complaint.id,
        metadata: { departmentId: data.departmentId },
      },
    });

    return complaint;
  });
}

export const COMPLAINT_STATE_CONFLICT = "COMPLAINT_STATE_CONFLICT";
export const COMPLAINT_PRIORITY_CONFLICT = "COMPLAINT_PRIORITY_CONFLICT";

const complaintMutationInclude = {
  department: true,
  assignedOfficer: {
    select: {
      id: true,
      fullName: true,
      email: true,
    },
  },
} as const;

async function createNotification(
  tx: Prisma.TransactionClient,
  userId: string,
  complaintId: string,
  type: string,
  title: string,
  message: string
) {
  await tx.notification.create({
    data: { userId, complaintId, type, title, message },
  });
}

async function updateComplaintIfCurrent(
  tx: Prisma.TransactionClient,
  complaintId: string,
  currentStatus: ComplaintStatus,
  nextStatus: ComplaintStatus,
  data: Prisma.ComplaintUpdateManyMutationInput,
  expectedAssignedOfficerId?: string
) {
  const updateResult = await tx.complaint.updateMany({
    where: {
      id: complaintId,
      status: currentStatus,
      ...(expectedAssignedOfficerId === undefined
        ? {}
        : { assignedOfficerId: expectedAssignedOfficerId }),
    },
    data: {
      ...data,
      status: nextStatus,
    },
  });

  if (updateResult.count !== 1) {
    throw new Error(COMPLAINT_STATE_CONFLICT);
  }

  return tx.complaint.findUniqueOrThrow({
    where: { id: complaintId },
    include: complaintMutationInclude,
  });
}

export async function findDepartmentById(departmentId: string) {
  return prisma.department.findUnique({
    where: {
      id: departmentId,
    },
    include: {
      municipality: {
        include: {
          district: {
            include: {
              state: true,
            },
          },
        },
      },
    },
  });
}

export async function listActiveDepartments(
  where: Prisma.DepartmentWhereInput,
  page: number,
  pageSize: number
) {
  const [items, total] = await prisma.$transaction([
    prisma.department.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        name: true,
        description: true,
        municipality: {
          select: {
            id: true,
            name: true,
            district: {
              select: {
                id: true,
                name: true,
                state: { select: { id: true, name: true, code: true } },
              },
            },
          },
        },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    prisma.department.count({ where }),
  ]);

  return {
    items,
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

export async function findAssignedComplaints(
  userId: string,
  query: Prisma.ComplaintWhereInput,
  page: number,
  pageSize: number
) {
  return findManagedComplaints({ ...query, assignedOfficerId: userId }, page, pageSize);
}

export async function findComplaintsByUserId(
  where: Prisma.ComplaintWhereInput,
  page: number,
  pageSize: number
) {
  const [items, total] = await prisma.$transaction([
    prisma.complaint.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        department: true,
        assignedOfficer: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }),
    prisma.complaint.count({ where }),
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

export async function findManagedComplaints(
  where: Prisma.ComplaintWhereInput,
  page: number,
  pageSize: number
) {
  const [items, total] = await prisma.$transaction([
    prisma.complaint.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        priority: true,
        resolvedAt: true,
        closedAt: true,
        createdAt: true,
        updatedAt: true,
        department: {
          select: {
            id: true,
            name: true,
            municipalityId: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
        assignedOfficer: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }),
    prisma.complaint.count({ where }),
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

export async function findComplaintById(id: string) {
  return prisma.complaint.findUnique({
    where: { id },
    include: {
      department: {
        include: {
          municipality: {
            include: {
              district: {
                include: {
                  state: true,
                },
              },
            },
          },
        },
      },
      assignedOfficer: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
    },
  });
}

export async function findUserById(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    include: {
      role: true,
      administrativeAssignment: true,
    },
  });
}

export async function assignComplaint(
  complaintId: string,
  officerId: string,
  actorId: string,
  currentStatus: ComplaintStatus
) {
  return prisma.$transaction(async (tx) => {
    const updateResult = await tx.complaint.updateMany({
      where: { id: complaintId, status: currentStatus },
      data: { assignedOfficerId: officerId },
    });

    if (updateResult.count !== 1) {
      throw new Error(COMPLAINT_STATE_CONFLICT);
    }

    const complaint = await tx.complaint.findUniqueOrThrow({
      where: { id: complaintId },
      include: {
        department: true,
        assignedOfficer: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });

    await tx.auditLog.create({
      data: {
        actorId,
        action: "COMPLAINT_ASSIGNED",
        entityType: "COMPLAINT",
        entityId: complaintId,
        metadata: { officerId },
      },
    });

    await createNotification(
      tx,
      officerId,
      complaintId,
      "COMPLAINT_ASSIGNED",
      "Complaint assigned",
      "A complaint has been assigned to you."
    );

    return complaint;
  });
}

export async function updateComplaintStatus(
  complaintId: string,
  currentStatus: ComplaintStatus,
  status: ComplaintStatus,
  changedById: string,
  resolutionNote?: string,
  expectedAssignedOfficerId?: string
) {
  return prisma.$transaction(async (tx) => {
    const latestHistory = await tx.complaintStatusHistory.findFirst({
      where: {
        complaintId,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const cycleNumber = latestHistory?.cycleNumber ?? 1;

    const complaint = await updateComplaintIfCurrent(
      tx,
      complaintId,
      currentStatus,
      status,
      status === ComplaintStatus.RESOLVED ? { resolvedAt: new Date() } : {},
      expectedAssignedOfficerId
    );

    await tx.complaintStatusHistory.create({
      data: {
        complaintId,
        status,
        changedById,
        resolutionNote: status === ComplaintStatus.RESOLVED ? resolutionNote : undefined,
        cycleNumber,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: changedById,
        action: "COMPLAINT_STATUS_CHANGED",
        entityType: "COMPLAINT",
        entityId: complaintId,
        metadata: { from: currentStatus, to: status },
      },
    });

    await createNotification(
      tx,
      complaint.createdById,
      complaintId,
      "COMPLAINT_STATUS_CHANGED",
      "Complaint status updated",
      `Your complaint status changed to ${status}.`
    );

    return complaint;
  });
}

export async function disputeComplaint(
  complaintId: string,
  currentStatus: ComplaintStatus,
  userId: string,
  reason: string
) {
  return prisma.$transaction(async (tx) => {
    const complaint = await tx.complaint.findUnique({
      where: {
        id: complaintId,
      },
    });

    if (!complaint) {
      throw new Error("Complaint not found.");
    }

    const latestHistory = await tx.complaintStatusHistory.findFirst({
      where: {
        complaintId,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    if (!latestHistory) {
      throw new Error("Complaint status history not found.");
    }

    const updatedComplaint = await updateComplaintIfCurrent(
      tx,
      complaintId,
      currentStatus,
      ComplaintStatus.DISPUTED,
      {}
    );

    await tx.complaintStatusHistory.create({
      data: {
        complaintId,
        status: ComplaintStatus.DISPUTED,
        changedById: userId,
        cycleNumber: latestHistory.cycleNumber,
        reason,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "COMPLAINT_DISPUTED",
        entityType: "COMPLAINT",
        entityId: complaintId,
        metadata: { reason },
      },
    });

    if (complaint.assignedOfficerId) {
      await createNotification(
        tx,
        complaint.assignedOfficerId,
        complaintId,
        "COMPLAINT_DISPUTED",
        "Complaint disputed",
        "A citizen has disputed a resolved complaint."
      );
    }

    return updatedComplaint;
  });
}
export async function reopenComplaint(
  complaintId: string,
  currentStatus: ComplaintStatus,
  userId: string,
  reason: string,
  expectedAssignedOfficerId?: string
) {
  return prisma.$transaction(async (tx) => {
    const complaint = await tx.complaint.findUnique({
      where: {
        id: complaintId,
      },
    });

    if (!complaint) {
      throw new Error("Complaint not found.");
    }

    const latestHistory = await tx.complaintStatusHistory.findFirst({
      where: {
        complaintId,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    if (!latestHistory) {
      throw new Error("Complaint status history not found.");
    }

    const newCycleNumber = latestHistory.cycleNumber + 1;

    const updatedComplaint = await updateComplaintIfCurrent(
      tx,
      complaintId,
      currentStatus,
      ComplaintStatus.REOPENED,
      { resolvedAt: null },
      expectedAssignedOfficerId
    );

    await tx.complaintStatusHistory.create({
      data: {
        complaintId,
        status: ComplaintStatus.REOPENED,
        changedById: userId,
        cycleNumber: newCycleNumber,
        reason,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "COMPLAINT_REOPENED",
        entityType: "COMPLAINT",
        entityId: complaintId,
        metadata: { reason, cycleNumber: newCycleNumber },
      },
    });

    await createNotification(
      tx,
      complaint.createdById,
      complaintId,
      "COMPLAINT_REOPENED",
      "Complaint reopened",
      "Your disputed complaint has been reopened for review."
    );

    return updatedComplaint;
  });
}
export async function rejectComplaint(
  complaintId: string,
  currentStatus: ComplaintStatus,
  userId: string,
  reason: string
) {
  return prisma.$transaction(async (tx) => {
    const latestHistory = await tx.complaintStatusHistory.findFirst({
      where: { complaintId },
      orderBy: { createdAt: "desc" },
    });

    const cycleNumber = latestHistory?.cycleNumber ?? 1;
    const complaint = await updateComplaintIfCurrent(
      tx,
      complaintId,
      currentStatus,
      ComplaintStatus.REJECTED,
      {}
    );

    await tx.complaintStatusHistory.create({
      data: {
        complaintId,
        status: ComplaintStatus.REJECTED,
        changedById: userId,
        cycleNumber,
        reason,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "COMPLAINT_REJECTED",
        entityType: "COMPLAINT",
        entityId: complaintId,
        metadata: { from: currentStatus, to: ComplaintStatus.REJECTED, reason },
      },
    });

    await createNotification(
      tx,
      complaint.createdById,
      complaintId,
      "COMPLAINT_REJECTED",
      "Complaint rejected",
      "Your complaint has been rejected."
    );

    return complaint;
  });
}

export async function updateComplaintPriority(
  complaintId: string,
  currentPriority: ComplaintPriority,
  nextPriority: ComplaintPriority,
  currentStatus: ComplaintStatus,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const updateResult = await tx.complaint.updateMany({
      where: { id: complaintId, priority: currentPriority, status: currentStatus },
      data: { priority: nextPriority },
    });

    if (updateResult.count !== 1) {
      throw new Error(COMPLAINT_PRIORITY_CONFLICT);
    }

    const complaint = await tx.complaint.findUniqueOrThrow({
      where: { id: complaintId },
      include: complaintMutationInclude,
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "COMPLAINT_PRIORITY_CHANGED",
        entityType: "COMPLAINT",
        entityId: complaintId,
        metadata: { from: currentPriority, to: nextPriority },
      },
    });

    await createNotification(
      tx,
      complaint.createdById,
      complaintId,
      "COMPLAINT_PRIORITY_CHANGED",
      "Complaint priority updated",
      `Your complaint priority is now ${nextPriority.toLowerCase()}.`
    );

    return complaint;
  });
}

export async function closeComplaint(
  complaintId: string,
  currentStatus: ComplaintStatus,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const latestHistory = await tx.complaintStatusHistory.findFirst({
      where: {
        complaintId,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const cycleNumber = latestHistory?.cycleNumber ?? 1;

    const complaint = await updateComplaintIfCurrent(
      tx,
      complaintId,
      currentStatus,
      ComplaintStatus.CLOSED,
      { closedAt: new Date() }
    );

    await tx.complaintStatusHistory.create({
      data: {
        complaintId,
        status: ComplaintStatus.CLOSED,
        changedById: userId,
        cycleNumber,
      },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "COMPLAINT_CLOSED",
        entityType: "COMPLAINT",
        entityId: complaintId,
        metadata: { from: currentStatus, to: ComplaintStatus.CLOSED },
      },
    });

    await createNotification(
      tx,
      complaint.createdById,
      complaintId,
      "COMPLAINT_CLOSED",
      "Complaint closed",
      "Your complaint has been closed."
    );

    return complaint;
  });
}

export async function getComplaintStatusHistory(
  complaintId: string,
  page: number,
  pageSize: number
) {
  const where = { complaintId };
  const [items, total] = await prisma.$transaction([
    prisma.complaintStatusHistory.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
    prisma.complaintStatusHistory.count({ where }),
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
