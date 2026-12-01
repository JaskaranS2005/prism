import { randomUUID } from "node:crypto";
import { NextFunction, Request, Response } from "express";

const requestIdPattern = /^[A-Za-z0-9._-]{1,128}$/;

export function getRequestId(value: string | string[] | undefined) {
  const candidate = Array.isArray(value) ? value[0] : value;

  return candidate && requestIdPattern.test(candidate) ? candidate : randomUUID();
}

export default function requestId(req: Request, res: Response, next: NextFunction) {
  const requestId = getRequestId(req.headers["x-request-id"]);

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);
  next();
}
