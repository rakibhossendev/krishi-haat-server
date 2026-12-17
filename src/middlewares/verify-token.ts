import type { NextFunction, Request, Response } from "express"
import { createRemoteJWKSet, jwtVerify } from "jose"

import { env } from "../config/env.config.ts"
import { ApiError } from "../shared/api-error.ts"

/** The client app's BetterAuth publishes its JWT keys at this well-known path. */
const JWK_SET_URL = new URL(`${env.CLIENT_URL}/api/auth/jwks`)

/**
 * Created lazily on the first protected request; jose fetches the key set
 * once and then refreshes it on its own (cooldown) when keys rotate.
 */
let jwkSet: ReturnType<typeof createRemoteJWKSet> | undefined

function getJwkSet(): ReturnType<typeof createRemoteJWKSet> {
  jwkSet ??= createRemoteJWKSet(JWK_SET_URL)
  return jwkSet
}

/**
 * Authentication (AGENTS S1): verifies the Bearer JWT issued by BetterAuth —
 * EdDSA signature checked against the auth app's published JWKS — then puts
 * the identity, and only the identity, on `req.user`. The token payload
 * never carries a role; authorization reads it from the database.
 *
 * Transport note (Plans.md, accepted deviation): BetterAuth 1.7.30's official
 * JWT plugin signs with asymmetric JWKS keys, so verification is done against
 * the JWKS endpoint instead of a shared HS256 secret.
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
    const { payload } = await jwtVerify(authorization.slice(7), getJwkSet(), {
      algorithms: ["EdDSA"],
    })

    if (typeof payload.email !== "string" || payload.email.length === 0) {
      next(new ApiError(401, "Unauthorized"))
      return
    }

    req.user = { email: payload.email }
    next()
  } catch {
    // Invalid signature, expired key set or a JWKS fetch failure — all fail closed.
    next(new ApiError(401, "Unauthorized"))
  }
}
