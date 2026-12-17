import { Router } from "express"

import { verifyAdmin } from "../../middlewares/verify-admin.ts"
import { verifyToken } from "../../middlewares/verify-token.ts"
import {
  deleteUserController,
  getMyProfileController,
  getUsersController,
  updateMyProfileController,
  updateOperatorVerificationController,
} from "./user.controller.ts"

export const userRouter = Router()

// Authenticated user self-profile (any role: user, operator, admin).
userRouter.get("/me", verifyToken, getMyProfileController)
userRouter.patch("/me", verifyToken, updateMyProfileController)

// Admin-only user management: JWT identity first, then role from the DB.
userRouter.get("/", verifyToken, verifyAdmin, getUsersController)
userRouter.patch(
  "/:userId/verification",
  verifyToken,
  verifyAdmin,
  updateOperatorVerificationController
)
userRouter.delete("/:userId", verifyToken, verifyAdmin, deleteUserController)
