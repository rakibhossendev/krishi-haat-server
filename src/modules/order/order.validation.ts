import { ObjectId } from "mongodb"

import type { OrderStatus } from "../../lib/db.ts"
import { ApiError } from "../../shared/api-error.ts"

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/

export type ValidatedPreOrderInput = {
  batchId: ObjectId
  quantityKg: number
  buyerPhone: string
  deliveryDistrict: string
  deliveryAddress: string
  idempotencyKey?: string
}

export function validateCreatePreOrderBody(
  rawBody: unknown
): ValidatedPreOrderInput {
  if (typeof rawBody !== "object" || rawBody === null || Array.isArray(rawBody)) {
    throw new ApiError(400, "Invalid request body")
  }

  const body = rawBody as Record<string, unknown>

  const rawBatchId = body.batchId
  if (
    typeof rawBatchId !== "string" ||
    !OBJECT_ID_REGEX.test(rawBatchId) ||
    !ObjectId.isValid(rawBatchId)
  ) {
    throw new ApiError(400, "Invalid batch ID")
  }

  const rawQty = body.quantityKg ?? body.quantity
  const quantityKg =
    typeof rawQty === "number" ? rawQty : Number(rawQty)
  if (!Number.isInteger(quantityKg) || quantityKg < 1) {
    throw new ApiError(
      400,
      "Quantity must be a whole number of at least 1 kg"
    )
  }

  const rawPhone = body.buyerPhone ?? body.phone
  if (typeof rawPhone !== "string" || rawPhone.trim().length < 6) {
    throw new ApiError(400, "Valid contact phone number is required")
  }
  const buyerPhone = rawPhone.trim().slice(0, 30)

  const rawDistrict = body.deliveryDistrict
  if (typeof rawDistrict !== "string" || rawDistrict.trim().length === 0) {
    throw new ApiError(400, "Delivery district is required")
  }
  const deliveryDistrict = rawDistrict.trim().slice(0, 80)

  const rawAddress = body.deliveryAddress
  if (typeof rawAddress !== "string" || rawAddress.trim().length < 5) {
    throw new ApiError(400, "Delivery address must be at least 5 characters")
  }
  const deliveryAddress = rawAddress.trim().slice(0, 300)

  const idempotencyKey =
    typeof body.idempotencyKey === "string" &&
    body.idempotencyKey.trim().length > 0
      ? body.idempotencyKey.trim().slice(0, 100)
      : undefined

  return {
    batchId: new ObjectId(rawBatchId),
    quantityKg,
    buyerPhone,
    deliveryDistrict,
    deliveryAddress,
    idempotencyKey,
  }
}

export function parseOrderObjectId(rawOrderId: unknown): ObjectId {
  if (
    typeof rawOrderId !== "string" ||
    !OBJECT_ID_REGEX.test(rawOrderId) ||
    !ObjectId.isValid(rawOrderId)
  ) {
    throw new ApiError(400, "Invalid order ID")
  }
  return new ObjectId(rawOrderId)
}

export function parseOrderStatusFilter(
  value: unknown
): OrderStatus | undefined {
  if (value === undefined) return undefined
  if (
    value === "pending" ||
    value === "confirmed" ||
    value === "dispatched" ||
    value === "delivered" ||
    value === "failed" ||
    value === "cancelled"
  ) {
    return value
  }
  throw new ApiError(400, "Invalid order status filter")
}
