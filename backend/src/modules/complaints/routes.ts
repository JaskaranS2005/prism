import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { RoleType } from "../../generated/prisma/client.js";
import { authorize } from "../../middleware/authorize.middleware.js";
import { complaintCreationRateLimit } from "../../middleware/rate-limit.middleware.js";
import {
  createComplaint,
  getMyComplaints,
  getManagedComplaints,
  getComplaintById,
  updateComplaintStatus,
  assignComplaint,
  disputeComplaint,
  reopenComplaint,
  getComplaintStatusHistory,
  closeComplaint,
  rejectComplaint,
  updateComplaintPriority,
  getActiveDepartments,
  getAssignedComplaints,
} from "./controller.js";

const router = Router();
const complaintAdminRoles = [
  RoleType.SUPER_ADMIN,
  RoleType.STATE_ADMIN,
  RoleType.DISTRICT_ADMIN,
  RoleType.MUNICIPAL_ADMIN,
  RoleType.DEPARTMENT_HEAD,
];

// Public, active-only reference data lets the complaint form populate before sign-in.
router.get("/departments", getActiveDepartments);

router.post(
  "/",
  complaintCreationRateLimit,
  authenticate,
  authorize(RoleType.CITIZEN),
  createComplaint
);

router.get("/my", authenticate, getMyComplaints);
router.get("/assigned", authenticate, authorize(RoleType.OFFICER), getAssignedComplaints);

router.get("/managed", authenticate, authorize(...complaintAdminRoles), getManagedComplaints);

router.get("/:id", authenticate, getComplaintById);
router.patch("/:id/assign", authenticate, authorize(...complaintAdminRoles), assignComplaint);
router.patch("/:id/status", authenticate, updateComplaintStatus);
router.patch(
  "/:id/priority",
  authenticate,
  authorize(...complaintAdminRoles),
  updateComplaintPriority
);
router.post("/:id/dispute", authenticate, disputeComplaint);
router.patch("/:id/reopen", authenticate, reopenComplaint);
router.patch("/:complaintId/close", authenticate, closeComplaint);
router.patch("/:id/reject", authenticate, authorize(...complaintAdminRoles), rejectComplaint);
router.get("/:complaintId/history", authenticate, getComplaintStatusHistory);
export default router;
