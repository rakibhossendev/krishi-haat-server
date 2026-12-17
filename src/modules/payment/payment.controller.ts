import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import { getAdminPayments } from "./payment.service.ts"

/** GET /api/payments/admin — lists all payment records + total VALID revenue. */
export const getAdminPaymentsController = asyncHandler(async (req, res) => {
  const result = await getAdminPayments(req.query)

  const response = new ApiResponse(
    200,
    "Payment transactions retrieved successfully",
    {
      payments: result.payments,
      totalValidRevenue: result.totalValidRevenue,
    },
    result.pagination
  )
  response.send(res)
})
