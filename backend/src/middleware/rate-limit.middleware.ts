import { rateLimit } from "express-rate-limit";

import { ApiResponse } from "../utils/ResponseWrapper.js";

const fifteenMinutes = 15 * 60 * 1000;

export function createRateLimiter(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_request, response) => {
      response
        .status(429)
        .json(new ApiResponse(false, "Too many requests. Please try again later."));
    },
  });
}

export const loginRateLimit = createRateLimiter(fifteenMinutes, 10);
export const registrationRateLimit = createRateLimiter(fifteenMinutes, 5);
export const complaintCreationRateLimit = createRateLimiter(fifteenMinutes, 30);
export const passwordChangeRateLimit = createRateLimiter(fifteenMinutes, 5);
