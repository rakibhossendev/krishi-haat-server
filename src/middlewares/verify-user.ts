import type { NextFunction, Request, Response } from "express"

import { users } from "../lib/db.ts"
import { ApiError } from "../shared/api-error.ts"

/**
 * Authorization (AGENTS S2): re-fetches the user by the verified email and
 * checks `role === "user"` from MongoDB — never from the token or client.
 */
export async function verifyUser(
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
      { projection: { role: 1 } }
    )

    if (user?.role !== "user") {
      next(new ApiError(403, "Forbidden"))
      return
    }

    next()
  } catch (error) {
    next(error)
  }
}
