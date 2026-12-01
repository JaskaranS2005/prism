import { Router } from "express";
import { RoleType } from "../../generated/prisma/client.js";

import { authenticate } from "../../middleware/auth.middleware.js";
import { authorize } from "../../middleware/authorize.middleware.js";
import {
  createGovernmentUser,
  getGovernmentUser,
  getAdministrativeHierarchy,
  getGovernmentUsers,
  getAuditLogs,
  updateGovernmentUserStatus,
} from "./controller.js";

const router = Router();
const governmentAdminRoles = [
  RoleType.SUPER_ADMIN,
  RoleType.STATE_ADMIN,
  RoleType.DISTRICT_ADMIN,
  RoleType.MUNICIPAL_ADMIN,
  RoleType.DEPARTMENT_HEAD,
];

router.get("/audit-logs", authenticate, authorize(RoleType.SUPER_ADMIN), getAuditLogs);

router.get("/users", authenticate, authorize(...governmentAdminRoles), getGovernmentUsers);

router.get("/users/:userId", authenticate, authorize(...governmentAdminRoles), getGovernmentUser);

router.get(
  "/hierarchy",
  authenticate,
  authorize(...governmentAdminRoles),
  getAdministrativeHierarchy
);

router.patch(
  "/users/:userId/status",
  authenticate,
  authorize(...governmentAdminRoles),
  updateGovernmentUserStatus
);

router.post("/users", authenticate, authorize(...governmentAdminRoles), createGovernmentUser);

export default router;
