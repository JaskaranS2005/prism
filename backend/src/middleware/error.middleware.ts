import { Request, Response, NextFunction } from "express";
import { Prisma } from "../generated/prisma/client.js";
import { ZodError } from "zod";
import ApiError from "../utils/ApiError.js";

export default function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction) {
  const withRequestId = <T extends object>(body: T) =>
    req.requestId ? { ...body, requestId: req.requestId } : body;

  if (err instanceof ApiError) {
    return res.status(err.statusCode).json(
      withRequestId({
        success: false,
        message: err.message,
      })
    );
  }

  if (err instanceof ZodError) {
    return res.status(400).json(
      withRequestId({
        success: false,
        message: "Validation failed.",
        errors: err.issues,
      })
    );
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    return res.status(409).json(
      withRequestId({
        success: false,
        message: "A resource with the same unique value already exists.",
      })
    );
  }

  if ((err as Error & { type?: string }).type === "entity.too.large") {
    return res.status(413).json(
      withRequestId({
        success: false,
        message: "Request body is too large.",
      })
    );
  }

  console.error(req.requestId ? `[${req.requestId}]` : "[unknown-request]", err);

  return res.status(500).json(
    withRequestId({
      success: false,
      message: "Internal Server Error",
    })
  );
}
