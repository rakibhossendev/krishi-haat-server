import { ApiError } from "../../shared/api-error.ts"
import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import {
  createPreOrder,
  getMyOrderDetail,
  getMyOrders,
} from "./order.service.ts"

/** POST /api/orders/pre-order (and POST /api/orders) — creates pending order & Stripe Checkout session. */
export const createPreOrderController = asyncHandler(async (req, res) => {
  if (!req.buyer) {
    throw new ApiError(403, "Forbidden")
  }

  const result = await createPreOrder(req.body, req.buyer)

  const response = new ApiResponse(
    201,
    "Pre-order created and payment initiated",
    result
  )
  response.send(res)
})

/** GET /api/orders/my — returns authenticated buyer's paginated orders. */
export const getMyOrdersController = asyncHandler(async (req, res) => {
  if (!req.buyer) {
    throw new ApiError(403, "Forbidden")
  }

  const result = await getMyOrders(req.query, req.buyer.email)

  const response = new ApiResponse(
    200,
    "Orders retrieved successfully",
    result.orders,
    result.pagination
  )
  response.send(res)
})

/** GET /api/orders/my/:id — returns a single order (by _id or tranId) for the buyer. */
export const getMyOrderDetailController = asyncHandler(async (req, res) => {
  if (!req.buyer) {
    throw new ApiError(403, "Forbidden")
  }

  const order = await getMyOrderDetail(req.params.id, req.buyer.email)

  const response = new ApiResponse(200, "Order retrieved successfully", order)
  response.send(res)
})
