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
      {
        projection: {
          _id: 1,
          name: 1,
          email: 1,
          role: 1,
          phone: 1,
          district: 1,
          address: 1,
        },
      }
    )

    if (user?.role !== "user") {
      next(new ApiError(403, "Forbidden"))
      return
    }

    req.buyer = {
      _id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      district: user.district,
      address: user.address,
    }

    next()
  } catch (error) {
    next(error)
  }
}
