import type { NextFunction, Request, Response } from "express"

import { users } from "../lib/db.ts"
import { ApiError } from "../shared/api-error.ts"

/**
 * Authorization (AGENTS S2): re-fetches the user by the verified email and
 * checks the role stored in MongoDB — never a role from the token or client.
 */
export async function verifyAdmin(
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

    const user = await users.findOne<{ email: string; role?: string }>(
      { email },
      { projection: { role: 1 } }
    )

    if (user?.role !== "admin") {
      next(new ApiError(403, "Forbidden"))
      return
    }

    next()
  } catch (error) {
    next(error)
  }
}
