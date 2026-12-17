import { ApiError } from "../../shared/api-error.ts"
import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import {
  getAdminDashboardStats,
  getOperatorDashboardStats,
  getUserDashboardStats,
} from "./dashboard.service.ts"

/** GET /api/dashboard/admin — global marketplace statistics. */
export const getAdminDashboardController = asyncHandler(async (_req, res) => {
  const stats = await getAdminDashboardStats()
  const response = new ApiResponse(
    200,
    "Admin dashboard statistics retrieved successfully",
    stats
  )
  response.send(res)
})

/** GET /api/dashboard/operator — operator-scoped statistics. */
export const getOperatorDashboardController = asyncHandler(async (req, res) => {
  if (!req.operator) {
    throw new ApiError(403, "Forbidden")
  }

  const stats = await getOperatorDashboardStats(
    req.operator.email,
    req.operator.isVerified
  )
  const response = new ApiResponse(
    200,
    "Operator dashboard statistics retrieved successfully",
    stats
  )
  response.send(res)
})

/** GET /api/dashboard/user — buyer-scoped statistics. */
export const getUserDashboardController = asyncHandler(async (req, res) => {
  if (!req.user?.email) {
    throw new ApiError(401, "Unauthorized")
  }

  const stats = await getUserDashboardStats(req.user.email)
  const response = new ApiResponse(
    200,
    "User dashboard statistics retrieved successfully",
    stats
  )
  response.send(res)
})
