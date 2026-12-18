import { ObjectId } from "mongodb"

import {
  constructStripeWebhookEvent,
  createStripeCheckoutSession,
  toStripeMinorAmount,
  type Stripe,
} from "../../lib/stripe.ts"
import type {
  PaymentRecordStatus,
  StoredOrder,
  StoredPayment,
} from "../../lib/db.ts"
import { ApiError } from "../../shared/api-error.ts"
import type { PaginationMeta } from "../../shared/api-response.ts"
import type { AuthenticatedBuyer } from "../../types/express.d.ts"
import { findBatchById } from "../batch/batch.repository.ts"
import { updateOrderStripeSession } from "../order/order.repository.ts"
import {
  confirmPaymentAndDecrementStock,
  findAdminPayments,
  findBuyerPayments,
  findOrderById,
  findOrderByStripeSessionId,
  findOrderByTranId,
  recordRefundEvent,
  recordUnsuccessfulPayment,
} from "./payment.repository.ts"

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 10
const MAX_LIMIT = 100
const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/

export type AdminPaymentListResult = {
  payments: StoredPayment[]
  totalValidRevenue: number
  pagination: PaginationMeta
}

export type CheckoutSessionResult = {
  orderId: string
  tranId: string
  sessionId: string
  checkoutUrl: string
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

/**
 * Initiates a Stripe Checkout Session for an existing pending order owned by
 * the authenticated buyer. Never trusts client-submitted amounts or statuses.
 */
export async function initiateCheckoutForOrder(
  rawBody: unknown,
  buyer: AuthenticatedBuyer
): Promise<CheckoutSessionResult> {
  if (typeof rawBody !== "object" || rawBody === null || Array.isArray(rawBody)) {
    throw new ApiError(400, "Invalid request body")
  }

  const rawOrderId = (rawBody as Record<string, unknown>).orderId
  if (
    typeof rawOrderId !== "string" ||
    !OBJECT_ID_REGEX.test(rawOrderId) ||
    !ObjectId.isValid(rawOrderId)
  ) {
    throw new ApiError(400, "Invalid orderId")
  }

  const order = await findOrderById(new ObjectId(rawOrderId))
  if (!order || order.buyerEmail !== buyer.email) {
    throw new ApiError(404, "Order not found")
  }

  if (order.status !== "pending" || order.paymentStatus !== "unpaid") {
    throw new ApiError(
      409,
      `Order is ${order.status} (${order.paymentStatus}) and cannot be paid`
    )
  }

  const batch = await findBatchById(order.batchId)
  if (!batch || batch.status !== "open") {
    throw new ApiError(409, "This harvest batch is no longer open for payment")
  }

  if (batch.availableKg < order.quantityKg) {
    throw new ApiError(409, `Only ${batch.availableKg} kg available in this batch`)
  }

  const session = await createStripeCheckoutSession({
    orderId: String(order._id),
    tranId: order.tranId,
    batchId: String(order.batchId),
    batchTitle: order.batchTitle,
    cropName: order.cropName,
    quantityKg: order.quantityKg,
    totalAmount: order.totalAmount,
    buyerEmail: buyer.email,
    idempotencyKey: `checkout_${String(order._id)}_${order.tranId}`,
  })

  await updateOrderStripeSession(
    order._id,
    session.sessionId,
    session.paymentIntentId
  )

  return {
    orderId: String(order._id),
    tranId: order.tranId,
    sessionId: session.sessionId,
    checkoutUrl: session.checkoutUrl,
  }
}

async function resolveOrderFromMetadata(
  metadata: Stripe.Metadata | null | undefined,
  stripeSessionId?: string
): Promise<StoredOrder | null> {
  const orderId = metadata?.orderId?.trim()
  const tranId = metadata?.tranId?.trim()

  if (orderId && OBJECT_ID_REGEX.test(orderId) && ObjectId.isValid(orderId)) {
    const byId = await findOrderById(new ObjectId(orderId))
    if (byId) return byId
  }

  if (tranId) {
    const byTran = await findOrderByTranId(tranId)
    if (byTran) return byTran
  }

  if (stripeSessionId) {
    return findOrderByStripeSessionId(stripeSessionId)
  }

  return null
}

function validateOrderMetadataConsistency(
  order: StoredOrder,
  metadata: Stripe.Metadata | null | undefined
): boolean {
  if (metadata?.orderId && metadata.orderId !== String(order._id)) {
    return false
  }
  if (metadata?.tranId && metadata.tranId !== order.tranId) {
    return false
  }
  if (
    metadata?.buyerEmail &&
    metadata.buyerEmail.toLowerCase() !== order.buyerEmail.toLowerCase()
  ) {
    return false
  }
  return true
}

/**
 * Verifies Stripe webhook signature and processes supported payment lifecycle
 * events idempotently inside MongoDB transactions.
 */
export async function handleStripeWebhookEvent(
  rawBody: Buffer,
  signatureHeader: string | undefined
): Promise<{ received: true; eventType: string; outcome: string }> {
  if (!signatureHeader || signatureHeader.trim().length === 0) {
    console.warn("[stripe:webhook] Rejected request: missing stripe-signature header")
    throw new ApiError(400, "Missing stripe-signature header")
  }

  const event = constructStripeWebhookEvent(rawBody, signatureHeader)

  switch (event.type) {
    case "checkout.session.completed": {
      const session = event.data.object as Stripe.Checkout.Session
      if (session.payment_status !== "paid") {
        return {
          received: true,
          eventType: event.type,
          outcome: "awaiting_payment",
        }
      }

      const order = await resolveOrderFromMetadata(session.metadata, session.id)
      if (!order) {
        console.info(
          "[stripe:webhook] Ignoring event without matching KrishiHaat order:",
          { eventId: event.id, eventType: event.type, sessionId: session.id }
        )
        return { received: true, eventType: event.type, outcome: "order_not_found" }
      }

      if (!validateOrderMetadataConsistency(order, session.metadata)) {
        console.warn("[stripe:webhook] Metadata mismatch:", {
          eventId: event.id,
          orderId: String(order._id),
        })
        throw new ApiError(400, "Webhook metadata does not match stored order")
      }

      const expectedMinor = toStripeMinorAmount(order.totalAmount)
      if (
        session.amount_total !== expectedMinor ||
        session.currency?.toLowerCase() !== "bdt"
      ) {
        console.warn("[stripe:webhook] Amount or currency mismatch:", {
          eventId: event.id,
          orderId: String(order._id),
          expectedMinor,
          receivedAmount: session.amount_total,
          receivedCurrency: session.currency,
        })
        throw new ApiError(400, "Webhook amount or currency mismatch")
      }

      const paymentIntentId =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id

      if (
        order.stripePaymentIntentId &&
        paymentIntentId &&
        order.stripePaymentIntentId !== paymentIntentId
      ) {
        throw new ApiError(400, "PaymentIntent mismatch for order")
      }

      const result = await confirmPaymentAndDecrementStock({
        order,
        valId: paymentIntentId ?? session.id,
        cardType: "Stripe Checkout",
        amount: order.totalAmount,
        currency: "BDT",
        stripeSessionId: session.id,
        stripePaymentIntentId: paymentIntentId,
        stripeEventId: event.id,
      })

      return { received: true, eventType: event.type, outcome: result.outcome }
    }

    case "payment_intent.succeeded": {
      const intent = event.data.object as Stripe.PaymentIntent
      const order = await resolveOrderFromMetadata(intent.metadata)
      if (!order) {
        console.info(
          "[stripe:webhook] Ignoring PaymentIntent event without matching KrishiHaat order:",
          { eventId: event.id, eventType: event.type, intentId: intent.id }
        )
        return { received: true, eventType: event.type, outcome: "order_not_found" }
      }

      if (!validateOrderMetadataConsistency(order, intent.metadata)) {
        throw new ApiError(400, "PaymentIntent metadata mismatch")
      }

      const expectedMinor = toStripeMinorAmount(order.totalAmount)
      if (
        intent.amount_received !== expectedMinor ||
        intent.currency?.toLowerCase() !== "bdt"
      ) {
        throw new ApiError(400, "PaymentIntent amount or currency mismatch")
      }

      if (
        order.stripePaymentIntentId &&
        order.stripePaymentIntentId !== intent.id
      ) {
        throw new ApiError(400, "PaymentIntent ID mismatch for order")
      }

      const result = await confirmPaymentAndDecrementStock({
        order,
        valId: intent.id,
        cardType: "Stripe Card",
        amount: order.totalAmount,
        currency: "BDT",
        stripePaymentIntentId: intent.id,
        stripeEventId: event.id,
      })

      return { received: true, eventType: event.type, outcome: result.outcome }
    }

    case "checkout.session.expired": {
      const session = event.data.object as Stripe.Checkout.Session
      const order = await resolveOrderFromMetadata(session.metadata, session.id)
      if (!order) {
        return { received: true, eventType: event.type, outcome: "order_not_found" }
      }

      await recordUnsuccessfulPayment({
        order,
        status: "CANCELLED",
        cardType: "Stripe Checkout",
        stripeSessionId: session.id,
        stripeEventId: event.id,
      })

      return { received: true, eventType: event.type, outcome: "expired" }
    }

    case "payment_intent.payment_failed": {
      const intent = event.data.object as Stripe.PaymentIntent
      const order = await resolveOrderFromMetadata(intent.metadata)
      if (!order) {
        console.info(
          "[stripe:webhook] Ignoring PaymentIntent event without matching KrishiHaat order:",
          { eventId: event.id, eventType: event.type, intentId: intent.id }
        )
        return { received: true, eventType: event.type, outcome: "order_not_found" }
      }

      await recordUnsuccessfulPayment({
        order,
        status: "FAILED",
        cardType: "Stripe Card",
        stripePaymentIntentId: intent.id,
        stripeEventId: event.id,
      })

      return { received: true, eventType: event.type, outcome: "failed" }
    }

    case "charge.refunded": {
      const charge = event.data.object as Stripe.Charge
      const order = await resolveOrderFromMetadata(charge.metadata)
      if (!order) {
        return { received: true, eventType: event.type, outcome: "order_not_found" }
      }

      await recordRefundEvent({ order, stripeEventId: event.id })
      return { received: true, eventType: event.type, outcome: "refund_recorded" }
    }

    default:
      return { received: true, eventType: event.type, outcome: "ignored" }
  }
}

export async function getMyPayments(
  query: Record<string, unknown>,
  buyerEmail: string
): Promise<{ payments: StoredPayment[]; pagination: PaginationMeta }> {
  const page = parsePositiveInt(query.page, "page", DEFAULT_PAGE)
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

export async function getAdminPayments(
  query: Record<string, unknown>
): Promise<AdminPaymentListResult> {
  const status = parsePaymentStatus(query.status)
  const search =
    typeof query.search === "string" ? query.search.trim() : undefined
  const page = parsePositiveInt(query.page, "page", DEFAULT_PAGE)
  const limit = parsePositiveInt(query.limit, "limit", DEFAULT_LIMIT, MAX_LIMIT)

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
