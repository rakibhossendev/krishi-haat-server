import { randomBytes } from "node:crypto"

import type { StoredOrder } from "../../lib/db.ts"
import { createStripeCheckoutSession } from "../../lib/stripe.ts"
import { ApiError } from "../../shared/api-error.ts"
import type { PaginationMeta } from "../../shared/api-response.ts"
import type { AuthenticatedBuyer } from "../../types/express.d.ts"
import { findBatchById } from "../batch/batch.repository.ts"
import { parsePaginationQuery } from "../batch/batch.validation.ts"
import {
  findOrderByIdForBuyer,
  findOrderByTranIdForBuyer,
  findOrdersByBuyer,
  findPendingOrderByIdempotencyKey,
  insertOrder,
  updateOrderStripeSession,
} from "./order.repository.ts"
import {
  parseOrderObjectId,
  parseOrderStatusFilter,
  validateCreatePreOrderBody,
} from "./order.validation.ts"

export type PreOrderResult = {
  order: StoredOrder
  checkoutUrl: string
  sessionId: string
  gatewayUrl: string
}

function generateTranId(): string {
  const rand = randomBytes(4).toString("hex").toUpperCase()
  return `KH-${Date.now()}-${rand}`
}

/**
 * Creates a pending pre-order with server-calculated subtotal & totalAmount,
 * enforces all batch eligibility & quantity rules, prevents duplicate submits
 * via `idempotencyKey`, and initiates a Stripe Checkout Session.
 *
 * Inventory Strategy (Challenge 4):
 * Stock (`availableKg`) is NOT decremented at order creation. It is decremented
 * atomically upon verified Stripe webhook confirmation inside a MongoDB
 * transaction. If stock runs out before webhook confirmation, the order is
 * marked `cancelled` + `refund_pending` while preserving the VALID payment.
 */
export async function createPreOrder(
  rawBody: unknown,
  buyer: AuthenticatedBuyer
): Promise<PreOrderResult> {
  const input = validateCreatePreOrderBody(rawBody)

  if (input.idempotencyKey) {
    const existingPending = await findPendingOrderByIdempotencyKey(
      buyer.email,
      input.idempotencyKey
    )
    if (existingPending) {
      const session = await createStripeCheckoutSession({
        orderId: String(existingPending._id),
        tranId: existingPending.tranId,
        batchId: String(existingPending.batchId),
        batchTitle: existingPending.batchTitle,
        cropName: existingPending.cropName,
        quantityKg: existingPending.quantityKg,
        totalAmount: existingPending.totalAmount,
        buyerEmail: existingPending.buyerEmail,
        idempotencyKey: input.idempotencyKey,
      })
      await updateOrderStripeSession(
        existingPending._id,
        session.sessionId,
        session.paymentIntentId
      )
      return {
        order: existingPending,
        checkoutUrl: session.checkoutUrl,
        sessionId: session.sessionId,
        gatewayUrl: session.checkoutUrl,
      }
    }
  }

  const batch = await findBatchById(input.batchId)
  if (!batch) {
    throw new ApiError(404, "Harvest batch not found")
  }

  if (batch.status !== "open") {
    throw new ApiError(
      409,
      `This batch is ${batch.status} and is no longer accepting pre-orders`
    )
  }

  if (new Date(batch.harvestDate).getTime() <= Date.now()) {
    throw new ApiError(409, "Harvest date has passed")
  }

  if (batch.availableKg <= 0) {
    throw new ApiError(409, "This harvest batch is sold out")
  }

  if (input.quantityKg < batch.minOrderKg) {
    throw new ApiError(
      400,
      `Minimum order quantity is ${batch.minOrderKg} kg`
    )
  }

  if (input.quantityKg > batch.availableKg) {
    throw new ApiError(
      400,
      `Only ${batch.availableKg} kg available in this batch`
    )
  }

  const subtotal = Number((input.quantityKg * batch.pricePerKg).toFixed(2))
  const totalAmount = Number((subtotal + batch.deliveryCharge).toFixed(2))
  const tranId = generateTranId()
  const now = new Date()

  const order = await insertOrder({
    batchId: batch._id,
    batchTitle: batch.title,
    cropName: batch.cropName,
    image: batch.image,
    harvestDate: batch.harvestDate,
    operatorEmail: batch.operatorEmail,
    farmName: batch.farmName,
    buyerName: buyer.name,
    buyerEmail: buyer.email,
    buyerPhone: input.buyerPhone,
    deliveryAddress: input.deliveryAddress,
    deliveryDistrict: input.deliveryDistrict,
    quantityKg: input.quantityKg,
    pricePerKg: batch.pricePerKg,
    subtotal,
    deliveryCharge: batch.deliveryCharge,
    totalAmount,
    status: "pending",
    paymentStatus: "unpaid",
    tranId,
    idempotencyKey: input.idempotencyKey,
    createdAt: now,
    updatedAt: now,
  })

  const session = await createStripeCheckoutSession({
    orderId: String(order._id),
    tranId: order.tranId,
    batchId: String(batch._id),
    batchTitle: batch.title,
    cropName: batch.cropName,
    quantityKg: order.quantityKg,
    totalAmount: order.totalAmount,
    buyerEmail: buyer.email,
    idempotencyKey: input.idempotencyKey,
  })
  await updateOrderStripeSession(
    order._id,
    session.sessionId,
    session.paymentIntentId
  )

  return {
    order,
    checkoutUrl: session.checkoutUrl,
    sessionId: session.sessionId,
    gatewayUrl: session.checkoutUrl,
  }
}

export async function getMyOrders(
  query: Record<string, unknown>,
  buyerEmail: string
): Promise<{ orders: StoredOrder[]; pagination: PaginationMeta }> {
  const { page, limit } = parsePaginationQuery(query)
  const status = parseOrderStatusFilter(query.status)

  const { orders, total } = await findOrdersByBuyer({
    buyerEmail,
    status,
    page,
    limit,
  })

  return {
    orders,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  }
}

export async function getMyOrderDetail(
  rawIdOrTranId: unknown,
  buyerEmail: string
): Promise<StoredOrder> {
  if (typeof rawIdOrTranId !== "string" || rawIdOrTranId.trim().length === 0) {
    throw new ApiError(400, "Invalid order reference")
  }

  const ref = rawIdOrTranId.trim()
  let order: StoredOrder | null = null

  if (ref.startsWith("KH-")) {
    order = await findOrderByTranIdForBuyer(ref, buyerEmail)
  } else {
    const orderId = parseOrderObjectId(ref)
    order = await findOrderByIdForBuyer(orderId, buyerEmail)
  }

  if (!order) {
    throw new ApiError(404, "Order not found")
  }

  return order
}
