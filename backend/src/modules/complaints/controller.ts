import { Request, Response, NextFunction } from "express";
import { ApiResponse } from "../../utils/ResponseWrapper.js";
import {
  assignComplaintSchema,
  activeDepartmentsQuerySchema,
  complaintHistoryQuerySchema,
  complaintIdParamSchema,
  complaintResourceParamSchema,
  createComplaintSchema,
  managedComplaintsQuerySchema,
  myComplaintsQuerySchema,
  rejectComplaintSchema,
  updateComplaintStatusSchema,
  updateComplaintPrioritySchema,
} from "./validation.js";
import {
  assignComplaintService,
  getComplaintStatusHistoryService,
  getManagedComplaintsService,
  updateComplaintPriorityService,
  getActiveDepartmentsService,
  getAssignedComplaintsService,
} from "./service.js";
import {
  createComplaintService,
  getComplaintByIdService,
  getMyComplaintsService,
  updateComplaintStatusService,
  closeComplaintService,
  rejectComplaintService,
} from "./service.js";
import { disputeComplaintService } from "./service.js";
import { disputeComplaintSchema } from "./validation.js";
import { reopenComplaintService } from "./service.js";
import { reopenComplaintSchema } from "./validation.js";

type ComplaintParams = {
  id: string;
};

export async function getActiveDepartments(req: Request, res: Response, next: NextFunction) {
  try {
    const query = activeDepartmentsQuerySchema.parse(req.query);
    const departments = await getActiveDepartmentsService(query);
    return res
      .status(200)
      .json(new ApiResponse(true, "Departments fetched successfully.", departments));
  } catch (error) {
    next(error);
  }
}

export async function getAssignedComplaints(req: Request, res: Response, next: NextFunction) {
  try {
    const query = managedComplaintsQuerySchema.parse(req.query);
    const complaints = await getAssignedComplaintsService(req.user!.id, query);
    return res
      .status(200)
      .json(new ApiResponse(true, "Assigned complaints fetched successfully.", complaints));
  } catch (error) {
    next(error);
  }
}

export async function createComplaint(req: Request, res: Response, next: NextFunction) {
  try {
    const data = createComplaintSchema.parse(req.body);

    const complaint = await createComplaintService(req.user!.id, req.user!.role, data);

    return res
      .status(201)
      .json(new ApiResponse(true, "Complaint created successfully.", complaint));
  } catch (error) {
    next(error);
  }
}

export async function getMyComplaints(req: Request, res: Response, next: NextFunction) {
  try {
    const query = myComplaintsQuerySchema.parse(req.query);
    const complaints = await getMyComplaintsService(req.user!.id, query);

    return res
      .status(200)
      .json(new ApiResponse(true, "Complaints fetched successfully.", complaints));
  } catch (error) {
    next(error);
  }
}

export async function getManagedComplaints(req: Request, res: Response, next: NextFunction) {
  try {
    const user = req.user!;
    const query = managedComplaintsQuerySchema.parse(req.query);
    const complaints = await getManagedComplaintsService(user.id, user.role, query);

    return res
      .status(200)
      .json(new ApiResponse(true, "Managed complaints fetched successfully.", complaints));
  } catch (error) {
    next(error);
  }
}

export async function getComplaintById(
  req: Request<ComplaintParams>,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = complaintIdParamSchema.parse(req.params);
    const complaint = await getComplaintByIdService(id, req.user!.id);

    return res
      .status(200)
      .json(new ApiResponse(true, "Complaint fetched successfully.", complaint));
  } catch (error) {
    next(error);
  }
}

export async function assignComplaint(
  req: Request<ComplaintParams>,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = complaintIdParamSchema.parse(req.params);
    const data = assignComplaintSchema.parse(req.body);

    const complaint = await assignComplaintService(id, req.user!.id, data);

    return res
      .status(200)
      .json(new ApiResponse(true, "Complaint assigned successfully.", complaint));
  } catch (error) {
    next(error);
  }
}
export async function updateComplaintStatus(
  req: Request<ComplaintParams>,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = complaintIdParamSchema.parse(req.params);
    const data = updateComplaintStatusSchema.parse(req.body);

    const complaint = await updateComplaintStatusService(id, req.user!.id, data);

    return res
      .status(200)
      .json(new ApiResponse(true, "Complaint status updated successfully.", complaint));
  } catch (error) {
    next(error);
  }
}

export async function updateComplaintPriority(
  req: Request<ComplaintParams>,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = complaintIdParamSchema.parse(req.params);
    const data = updateComplaintPrioritySchema.parse(req.body);
    const complaint = await updateComplaintPriorityService(id, req.user!.id, data);

    return res
      .status(200)
      .json(new ApiResponse(true, "Complaint priority updated successfully.", complaint));
  } catch (error) {
    next(error);
  }
}

export async function disputeComplaint(
  req: Request<ComplaintParams>,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = complaintIdParamSchema.parse(req.params);
    const data = disputeComplaintSchema.parse(req.body);

    const complaint = await disputeComplaintService(id, req.user!.id, data);

    return res
      .status(200)
      .json(new ApiResponse(true, "Complaint disputed successfully.", complaint));
  } catch (error) {
    next(error);
  }
}
export async function reopenComplaint(
  req: Request<ComplaintParams>,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = complaintIdParamSchema.parse(req.params);
    const data = reopenComplaintSchema.parse(req.body);

    const complaint = await reopenComplaintService(id, req.user!.id, data);

    return res
      .status(200)
      .json(new ApiResponse(true, "Complaint reopened successfully.", complaint));
  } catch (error) {
    next(error);
  }
}

export async function closeComplaint(
  req: Request<{ complaintId: string }>,
  res: Response,
  next: NextFunction
) {
  try {
    const { complaintId } = complaintResourceParamSchema.parse(req.params);
    const userId = req.user!.id;

    const complaint = await closeComplaintService(complaintId, userId);

    return res.status(200).json(new ApiResponse(true, "Complaint closed successfully.", complaint));
  } catch (error) {
    next(error);
  }
}

export async function rejectComplaint(
  req: Request<ComplaintParams>,
  res: Response,
  next: NextFunction
) {
  try {
    const { id } = complaintIdParamSchema.parse(req.params);
    const { reason } = rejectComplaintSchema.parse(req.body);
    const complaint = await rejectComplaintService(id, req.user!.id, reason);

    return res
      .status(200)
      .json(new ApiResponse(true, "Complaint rejected successfully.", complaint));
  } catch (error) {
    next(error);
  }
}

export async function getComplaintStatusHistory(
  req: Request<{ complaintId: string }>,
  res: Response,
  next: NextFunction
) {
  try {
    const { complaintId } = complaintResourceParamSchema.parse(req.params);
    const userId = req.user!.id;
    const query = complaintHistoryQuerySchema.parse(req.query);

    const history = await getComplaintStatusHistoryService(complaintId, userId, query);

    return res
      .status(200)
      .json(new ApiResponse(true, "Complaint status history fetched successfully.", history));
  } catch (error) {
    next(error);
  }
}
