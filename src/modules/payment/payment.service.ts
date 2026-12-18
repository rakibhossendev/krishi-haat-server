import { env } from "../../config/env.config.ts"
import type { PaymentRecordStatus, StoredPayment } from "../../lib/db.ts"
import { validateSSLCommerzPayment } from "../../lib/sslcommerz.ts"
import { ApiError } from "../../shared/api-error.ts"
import type { PaginationMeta } from "../../shared/api-response.ts"
import {
  confirmPaymentAndDecrementStock,
  findAdminPayments,
  findBuyerPayments,
  findOrderByTranId,
  findValidPaymentByOrderIdOrValId,
  recordUnsuccessfulPayment,
} from "./payment.repository.ts"

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 10
const MAX_LIMIT = 100
const VALIDATION_MAX_RETRIES = 3

export type AdminPaymentListResult = {
  payments: StoredPayment[]
  totalValidRevenue: number
  pagination: PaginationMeta
}

function parsePaymentStatus(value: unknown): PaymentRecordStatus | undefined {
  if (value === undefined) return undefined
  if (value === "VALID" || value === "FAILED" || value === "CANCELLED") {
    return value
  }
  throw new ApiError(400, "Invalid payment status filter")
}

function parsePositiveInt(
  value: unknown,
  label: string,
  fallback: number,
  max?: number
): number {
  if (value === undefined) return fallback
  if (typeof value !== "string") {
    throw new ApiError(400, `Invalid ${label}`)
  }
  const parsed = Number(value)
  if (
    !Number.isInteger(parsed) ||
    parsed < 1 ||
    (max !== undefined && parsed > max)
  ) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return parsed
}

function buildClientRedirect(
  path: string,
  params: Record<string, string | undefined>
): string {
  const base = env.CLIENT_SIDE_BASE_URL.replace(/\/$/, "")
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v) qs.set(k, v)
  }
  const query = qs.toString()
  return query ? `${base}${path}?${query}` : `${base}${path}`
}

async function validateWithRetry(valId: string) {
  let lastError: unknown
  for (let attempt = 1; attempt <= VALIDATION_MAX_RETRIES; attempt += 1) {
    try {
      return await validateSSLCommerzPayment(valId)
    } catch (error) {
      lastError = error
      if (attempt < VALIDATION_MAX_RETRIES) {
        await new Promise((r) => setTimeout(r, attempt * 300))
      }
    }
  }
  throw lastError
}

export type VerifiedCallbackOutcome = {
  redirectUrl: string
  status:
    | "valid"
    | "soldout"
    | "unverified"
    | "invalid"
    | "failed"
    | "cancelled"
}

/**
 * Shared server-side verification for both `success` redirect and `ipn` webhook.
 * Never trusts client/callback amounts or statuses directly — always calls
 * SSLCommerz Validation API and matches `tranId`, `amount`, and `currency`.
 */
export async function processSuccessOrIpnCallback(params: {
  tranId?: string
  valId?: string
}): Promise<VerifiedCallbackOutcome> {
  const tranId = params.tranId?.trim()
  const valId = params.valId?.trim()

  if (!tranId || !valId) {
    return {
      status: "invalid",
      redirectUrl: buildClientRedirect("/payment/fail", {
        reason: "missing_params",
      }),
    }
  }

  const order = await findOrderByTranId(tranId)
  if (!order) {
    return {
      status: "invalid",
      redirectUrl: buildClientRedirect("/payment/fail", {
        tranId,
        reason: "order_not_found",
      }),
    }
  }

  // Idempotency guard (S9): already confirmed or cancelled-refund-pending
  const existingValid = await findValidPaymentByOrderIdOrValId(
    order._id,
    valId
  )
  if (existingValid || order.status === "confirmed") {
    const isSoldOut = order.paymentStatus === "refund_pending"
    return {
      status: isSoldOut ? "soldout" : "valid",
      redirectUrl: buildClientRedirect("/payment/success", {
        status: isSoldOut ? "soldout" : "valid",
        tranId: order.tranId,
        orderId: String(order._id),
      }),
    }
  }

  let validation
  try {
    validation = await validateWithRetry(valId)
  } catch (error) {
    console.error("[payment] Validation API unreachable after retries:", error)
    return {
      status: "unverified",
      redirectUrl: buildClientRedirect("/payment/success", {
        status: "unverified",
        tranId: order.tranId,
        orderId: String(order._id),
      }),
    }
  }

  const isStatusOk =
    validation.status === "VALID" || validation.status === "VALIDATED"
  const isTranMatch = validation.tranId === order.tranId
  const isAmountMatch = Math.abs(validation.amount - order.totalAmount) <= 0.01
  const isCurrencyMatch = validation.currency === "BDT"

  if (!isStatusOk || !isTranMatch || !isAmountMatch || !isCurrencyMatch) {
    console.warn("[payment] Validation mismatch:", {
      tranId: order.tranId,
      isStatusOk,
      isTranMatch,
      isAmountMatch,
      isCurrencyMatch,
    })
    return {
      status: "invalid",
      redirectUrl: buildClientRedirect("/payment/fail", {
        tranId: order.tranId,
        reason: "validation_mismatch",
      }),
    }
  }

  const result = await confirmPaymentAndDecrementStock({
    order,
    valId: validation.valId,
    cardType: validation.cardType,
    amount: order.totalAmount,
    currency: "BDT",
  })

  if (result.outcome === "sold_out") {
    return {
      status: "soldout",
      redirectUrl: buildClientRedirect("/payment/success", {
        status: "soldout",
        tranId: order.tranId,
        orderId: String(order._id),
      }),
    }
  }

  return {
    status: "valid",
    redirectUrl: buildClientRedirect("/payment/success", {
      status: "valid",
      tranId: order.tranId,
      orderId: String(order._id),
    }),
  }
}

export async function processFailOrCancelCallback(params: {
  tranId?: string
  kind: "fail" | "cancel"
  cardType?: string
}): Promise<string> {
  const tranId = params.tranId?.trim()
  const targetPath =
    params.kind === "fail" ? "/payment/fail" : "/payment/cancel"

  if (!tranId) {
    return buildClientRedirect(targetPath, {})
  }

  const order = await findOrderByTranId(tranId)
  if (order) {
    await recordUnsuccessfulPayment({
      order,
      status: params.kind === "fail" ? "FAILED" : "CANCELLED",
      cardType: params.cardType,
    })
  }

  return buildClientRedirect(targetPath, { tranId })
}

export async function getMyPayments(
  query: Record<string, unknown>,
  buyerEmail: string
): Promise<{ payments: StoredPayment[]; pagination: PaginationMeta }> {
  const page = parsePositiveInt(query.page, "page number", DEFAULT_PAGE)
  const limit = parsePositiveInt(query.limit, "limit", DEFAULT_LIMIT, MAX_LIMIT)

  const { payments, total } = await findBuyerPayments(buyerEmail, page, limit)

  return {
    payments,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  }
}

/** Lists all payment transactions + total VALID revenue for Admin. */
export async function getAdminPayments(
  query: Record<string, unknown>
): Promise<AdminPaymentListResult> {
  const status = parsePaymentStatus(query.status)
  const page = parsePositiveInt(query.page, "page number", DEFAULT_PAGE)
  const limit = parsePositiveInt(query.limit, "limit", DEFAULT_LIMIT, MAX_LIMIT)
  const search =
    typeof query.search === "string" && query.search.trim().length > 0
      ? query.search.trim()
      : undefined

  const { payments, total, totalValidRevenue } = await findAdminPayments({
    status,
    search,
    page,
    limit,
  })

  return {
    payments,
    totalValidRevenue,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  }
}
