import { Router } from "express"

import { verifyAdmin } from "../../middlewares/verify-admin.ts"
import { verifyToken } from "../../middlewares/verify-token.ts"
import { getUsersController } from "./user.controller.ts"

export const userRouter = Router()

// Admin-only user management: JWT identity first, then role from the DB.
userRouter.get("/", verifyToken, verifyAdmin, getUsersController)
