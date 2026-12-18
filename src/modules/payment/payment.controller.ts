import type { Request } from "express"

import { ApiError } from "../../shared/api-error.ts"
import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import {
  getAdminPayments,
  getMyPayments,
  processFailOrCancelCallback,
  processSuccessOrIpnCallback,
} from "./payment.service.ts"

function readCallbackParam(req: Request, key: string): string | undefined {
  const body = req.body as Record<string, unknown> | undefined
  const fromBody = body && typeof body[key] === "string" ? body[key] : undefined
  if (fromBody) return fromBody
  const fromQuery =
    typeof req.query[key] === "string" ? (req.query[key] as string) : undefined
  return fromQuery
}

/** GET|POST /api/payment/success — validates with SSLCommerz and redirects to client. */
export const paymentSuccessCallbackController = asyncHandler(
  async (req, res) => {
    const tranId = readCallbackParam(req, "tran_id")
    const valId = readCallbackParam(req, "val_id")

    const outcome = await processSuccessOrIpnCallback({ tranId, valId })
    res.redirect(302, outcome.redirectUrl)
  }
)

/** GET|POST /api/payment/fail — marks pending order failed and redirects to client. */
export const paymentFailCallbackController = asyncHandler(async (req, res) => {
  const tranId = readCallbackParam(req, "tran_id")
  const cardType = readCallbackParam(req, "card_type")

  const redirectUrl = await processFailOrCancelCallback({
    tranId,
    kind: "fail",
    cardType,
  })
  res.redirect(302, redirectUrl)
})

/** GET|POST /api/payment/cancel — marks pending order failed + CANCELLED record. */
export const paymentCancelCallbackController = asyncHandler(
  async (req, res) => {
    const tranId = readCallbackParam(req, "tran_id")
    const cardType = readCallbackParam(req, "card_type")

    const redirectUrl = await processFailOrCancelCallback({
      tranId,
      kind: "cancel",
      cardType,
    })
    res.redirect(302, redirectUrl)
  }
)

/** POST /api/payment/ipn — server-to-server SSLCommerz IPN notification handler. */
export const paymentIpnController = asyncHandler(async (req, res) => {
  const tranId = readCallbackParam(req, "tran_id")
  const valId = readCallbackParam(req, "val_id")
  const rawStatus = readCallbackParam(req, "status")?.toUpperCase()
  const cardType = readCallbackParam(req, "card_type")

  if (rawStatus === "FAILED") {
    await processFailOrCancelCallback({ tranId, kind: "fail", cardType })
    new ApiResponse(200, "IPN processed (FAILED)", { status: "failed" }).send(
      res
    )
    return
  }

  if (rawStatus === "CANCELLED") {
    await processFailOrCancelCallback({ tranId, kind: "cancel", cardType })
    new ApiResponse(200, "IPN processed (CANCELLED)", {
      status: "cancelled",
    }).send(res)
    return
  }

  const outcome = await processSuccessOrIpnCallback({ tranId, valId })
  new ApiResponse(200, "IPN processed", { status: outcome.status }).send(res)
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
