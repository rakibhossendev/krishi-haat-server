import { ApiError } from "../../shared/api-error.ts"
import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import {
  getAdminPayments,
  getMyPayments,
  handleStripeWebhookEvent,
  initiateCheckoutForOrder,
} from "./payment.service.ts"

/** POST /api/payments/checkout — initiates Stripe Checkout for an existing pending order. */
export const createCheckoutSessionController = asyncHandler(async (req, res) => {
  if (!req.buyer) {
    throw new ApiError(403, "Forbidden")
  }

  const result = await initiateCheckoutForOrder(req.body, req.buyer)
  new ApiResponse(
    200,
    "Stripe checkout session created successfully",
    result
  ).send(res)
})

/** POST /api/payments/webhook — verifies Stripe signature and processes events. */
export const stripeWebhookController = asyncHandler(async (req, res) => {
  if (!Buffer.isBuffer(req.body)) {
    throw new ApiError(400, "Raw request body is required for Stripe webhook")
  }

  const signature = req.headers["stripe-signature"]
  const sigHeader = Array.isArray(signature) ? signature[0] : signature
  const result = await handleStripeWebhookEvent(req.body, sigHeader)

  res.status(200).json(result)
})

/** GET /api/payments/my — returns authenticated buyer's payment history. */
export const getMyPaymentsController = asyncHandler(async (req, res) => {
  if (!req.buyer) {
    throw new ApiError(403, "Forbidden")
  }

  const result = await getMyPayments(req.query, req.buyer.email)
  new ApiResponse(
    200,
    "Payment history retrieved successfully",
    result.payments,
    result.pagination
  ).send(res)
})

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
