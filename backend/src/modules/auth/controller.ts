import { NextFunction, Request, Response } from "express";
import { ApiResponse } from "../../utils/ResponseWrapper.js";
import {
  changeUserPassword,
  loginUser,
  logoutUser,
  refreshAccessToken,
  registerUser,
} from "./service.js";
import {
  changePasswordSchema,
  loginUserSchema,
  refreshTokenSchema,
  registerUserSchema,
} from "./validation.js";

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const validatedData = registerUserSchema.parse(req.body);

    const user = await registerUser(validatedData);

    res.status(201).json(new ApiResponse(true, "User registered successfully.", user));
  } catch (error) {
    next(error);
  }
}
export async function me(req: Request, res: Response) {
  return res.status(200).json(new ApiResponse(true, "Profile fetched successfully.", req.user));
}
export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const data = loginUserSchema.parse(req.body);

    const result = await loginUser(data);

    return res.status(200).json(new ApiResponse(true, "Login successful.", result));
  } catch (error) {
    next(error);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction) {
  try {
    const data = refreshTokenSchema.parse(req.body);
    const result = await refreshAccessToken(data);

    return res.status(200).json(new ApiResponse(true, "Token refreshed successfully.", result));
  } catch (error) {
    next(error);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    const data = refreshTokenSchema.parse(req.body);
    await logoutUser(data);

    return res.status(200).json(new ApiResponse(true, "Logout successful."));
  } catch (error) {
    next(error);
  }
}

export async function changePassword(req: Request, res: Response, next: NextFunction) {
  try {
    const data = changePasswordSchema.parse(req.body);
    await changeUserPassword(req.user!.id, data);

    return res.status(200).json(new ApiResponse(true, "Password changed successfully."));
  } catch (error) {
    next(error);
  }
}
