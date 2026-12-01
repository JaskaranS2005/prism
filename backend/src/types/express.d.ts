import "express";
import type { RoleType } from "../generated/prisma/client.js";

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      user?: {
        id: string;
        role: RoleType;
        administrativeScope?: {
          stateId?: string;
          districtId?: string;
          municipalityId?: string;
          departmentId?: string;
        };
      };
    }
  }
}

export {};
