import { NextFunction, Request, Response } from "express";
import { RoleType } from "../../generated/prisma/client.js";

import { ApiResponse } from "../../utils/ResponseWrapper.js";
import {
  createGovernmentUserService,
  getGovernmentUserService,
  getAdministrativeHierarchyService,
  listGovernmentUsersService,
  listAuditLogsService,
  updateGovernmentUserStatusService,
} from "./service.js";
import {
  createGovernmentUserSchema,
  governmentUserIdParamSchema,
  governmentUsersQuerySchema,
  auditLogsQuerySchema,
  updateGovernmentUserStatusSchema,
} from "./validation.js";

export async function getAdministrativeHierarchy(req: Request, res: Response, next: NextFunction) {
  try {
    const creator = req.user!;
    const hierarchy = await getAdministrativeHierarchyService(creator.id, creator.role as RoleType);

    return res
      .status(200)
      .json(new ApiResponse(true, "Administrative hierarchy fetched successfully.", hierarchy));
  } catch (error) {
    next(error);
  }
}

export async function createGovernmentUser(req: Request, res: Response, next: NextFunction) {
  try {
    const data = createGovernmentUserSchema.parse(req.body);

    const creator = req.user!;

    const user = await createGovernmentUserService(creator.id, creator.role as RoleType, data);

    return res
      .status(201)
      .json(new ApiResponse(true, "Government user created successfully.", user));
  } catch (error) {
    next(error);
  }
}

export async function getGovernmentUsers(req: Request, res: Response, next: NextFunction) {
  try {
    const creator = req.user!;
    const query = governmentUsersQuerySchema.parse(req.query);
    const users = await listGovernmentUsersService(creator.id, creator.role as RoleType, query);

    return res
      .status(200)
      .json(new ApiResponse(true, "Government users fetched successfully.", users));
  } catch (error) {
    next(error);
  }
}

export async function getGovernmentUser(
  req: Request<{ userId: string }>,
  res: Response,
  next: NextFunction
) {
  try {
    const { userId } = governmentUserIdParamSchema.parse(req.params);
    const creator = req.user!;
    const user = await getGovernmentUserService(creator.id, creator.role as RoleType, userId);

    return res
      .status(200)
      .json(new ApiResponse(true, "Government user fetched successfully.", user));
  } catch (error) {
    next(error);
  }
}

export async function getAuditLogs(req: Request, res: Response, next: NextFunction) {
  try {
    const query = auditLogsQuerySchema.parse(req.query);
    const logs = await listAuditLogsService(req.user!.id, req.user!.role as RoleType, query);

    return res.status(200).json(new ApiResponse(true, "Audit logs fetched successfully.", logs));
  } catch (error) {
    next(error);
  }
}

export async function updateGovernmentUserStatus(
  req: Request<{ userId: string }>,
  res: Response,
  next: NextFunction
) {
  try {
    const { isActive } = updateGovernmentUserStatusSchema.parse(req.body);
    const { userId } = governmentUserIdParamSchema.parse(req.params);
    const creator = req.user!;
    const user = await updateGovernmentUserStatusService(
      creator.id,
      creator.role as RoleType,
      userId,
      isActive
    );

    return res
      .status(200)
      .json(new ApiResponse(true, "Government user status updated successfully.", user));
  } catch (error) {
    next(error);
  }
}
