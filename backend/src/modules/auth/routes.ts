import { Router } from "express";
import { NextFunction, Request, Response } from "express";

import { authenticate } from "../../middleware/auth.middleware.js";
import {
  createRateLimiter,
  loginRateLimit,
  passwordChangeRateLimit,
  registrationRateLimit,
} from "../../middleware/rate-limit.middleware.js";
import { changePassword, login, logout, me, refresh, register } from "./controller.js";

const router = Router();

function noStore(_request: Request, response: Response, next: NextFunction) {
  response.setHeader("Cache-Control", "no-store");
  next();
}

router.use(noStore);

router.post("/register", registrationRateLimit, register);
router.post("/login", loginRateLimit, login);
router.post("/refresh", createRateLimiter(15 * 60 * 1000, 20), refresh);
router.post("/logout", createRateLimiter(15 * 60 * 1000, 20), logout);
router.patch("/password", passwordChangeRateLimit, authenticate, changePassword);

router.get("/me", authenticate, me);

export default router;
