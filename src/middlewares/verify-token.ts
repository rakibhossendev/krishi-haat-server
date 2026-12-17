import type { NextFunction, Request, Response } from "express"
import { createRemoteJWKSet, jwtVerify } from "jose"

import { env } from "../config/env.config.ts"
import { ApiError } from "../shared/api-error.ts"

const JWKS = createRemoteJWKSet(
  new URL("/api/auth/jwks", env.CLIENT_SIDE_BASE_URL)
)

/**
 * Authentication (AGENTS S1): verifies the Bearer JWT signature and expiry
 * against BetterAuth's JWKS endpoint (`EdDSA`), then puts the identity — and
 * only the identity — on `req.user`. The token payload never carries a role;
 * authorization reads it from the database.
 */
export async function verifyToken(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const authorization = req.headers.authorization

  if (!authorization?.startsWith("Bearer ")) {
    next(new ApiError(401, "Unauthorized"))
    return
  }

  try {
    const { payload } = await jwtVerify(authorization.slice(7), JWKS, {
      algorithms: ["EdDSA"],
    })

    if (typeof payload.email !== "string" || payload.email.length === 0) {
      next(new ApiError(401, "Unauthorized"))
      return
    }

    req.user = { email: payload.email }
    next()
  } catch {
    next(new ApiError(401, "Unauthorized"))
  }
}
