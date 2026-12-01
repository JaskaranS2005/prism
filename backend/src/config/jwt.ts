import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "./env.js";
import ApiError from "../utils/ApiError.js";

export interface JwtPayload {
  userId: string;
  role: string;
}

export function generateAccessToken(payload: JwtPayload) {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
    algorithm: "HS256",
  });
}

export function verifyAccessToken(token: string) {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ["HS256"],
    });

    if (
      typeof decoded !== "object" ||
      decoded === null ||
      typeof decoded.userId !== "string" ||
      decoded.userId.length === 0 ||
      typeof decoded.role !== "string" ||
      decoded.role.length === 0
    ) {
      throw new Error("Invalid JWT payload.");
    }

    return decoded as JwtPayload;
  } catch {
    throw new ApiError(401, "Invalid or expired token.");
  }
}
