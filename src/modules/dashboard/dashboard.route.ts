import { Router } from "express"

import { verifyAdmin } from "../../middlewares/verify-admin.ts"
import { verifyOperator } from "../../middlewares/verify-operator.ts"
import { verifyToken } from "../../middlewares/verify-token.ts"
import { verifyUser } from "../../middlewares/verify-user.ts"
import {
  getAdminDashboardController,
  getOperatorDashboardController,
  getUserDashboardController,
} from "./dashboard.controller.ts"

export const dashboardRouter = Router()

dashboardRouter.get(
  "/admin",
  verifyToken,
  verifyAdmin,
  getAdminDashboardController
)
dashboardRouter.get(
  "/operator",
  verifyToken,
  verifyOperator,
  getOperatorDashboardController
)
dashboardRouter.get(
  "/user",
  verifyToken,
  verifyUser,
  getUserDashboardController
)
