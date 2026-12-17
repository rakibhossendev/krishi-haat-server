import type { NextFunction, Request, Response } from "express"

import { users } from "../lib/db.ts"
import { ApiError } from "../shared/api-error.ts"

/**
 * Authorization (AGENTS S2): re-fetches the user by the verified email and
 * checks `role === "operator"` from MongoDB — never from the token or client.
 */
export async function verifyOperator(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const email = req.user?.email

    if (!email) {
      next(new ApiError(401, "Unauthorized"))
      return
    }

    const user = await users.findOne(
      { email },
      {
        projection: {
          _id: 1,
          name: 1,
          email: 1,
          role: 1,
          farmName: 1,
          isVerified: 1,
        },
      }
    )

    if (user?.role !== "operator") {
      next(new ApiError(403, "Forbidden"))
      return
    }

    req.operator = {
      _id: user._id,
      name: user.name,
      email: user.email,
      farmName: user.farmName ?? "",
      isVerified: Boolean(user.isVerified),
    }

    next()
  } catch (error) {
    next(error)
  }
}

/**
 * Verification gate (AGENTS S3): batch write operations require the operator's
 * DB `isVerified` flag to be `true`.
 */
export function requireVerifiedOperator(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  if (!req.operator?.isVerified) {
    next(
      new ApiError(
        403,
        "Your account is waiting for admin verification. You can create batches after you are verified."
      )
    )
    return
  }

  next()
}
