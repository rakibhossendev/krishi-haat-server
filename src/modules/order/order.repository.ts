import { ObjectId, type Filter } from "mongodb"

import {
  ordersCollection,
  type OrderStatus,
  type StoredOrder,
} from "../../lib/db.ts"

export type NewOrderDocument = Omit<StoredOrder, "_id">

function idVariants(id: ObjectId | string): Array<ObjectId | string> {
  const hex = typeof id === "string" ? id : id.toHexString()
  return ObjectId.isValid(hex) ? [new ObjectId(hex), hex] : [hex]
}

export async function insertOrder(
  doc: NewOrderDocument
): Promise<StoredOrder> {
  const _id = new ObjectId()
  const order: StoredOrder = { _id, ...doc }
  await ordersCollection.insertOne(order)
  return order
}

export async function findOrderByIdForBuyer(
  orderId: ObjectId,
  buyerEmail: string
): Promise<StoredOrder | null> {
  return ordersCollection.findOne({
    _id: { $in: idVariants(orderId) } as unknown as ObjectId,
    buyerEmail,
  })
}

export async function findOrderByTranIdForBuyer(
  tranId: string,
  buyerEmail: string
): Promise<StoredOrder | null> {
  return ordersCollection.findOne({ tranId, buyerEmail })
}

export async function findPendingOrderByIdempotencyKey(
  buyerEmail: string,
  idempotencyKey: string
): Promise<StoredOrder | null> {
  return ordersCollection.findOne({
    buyerEmail,
    idempotencyKey,
    status: "pending",
    paymentStatus: "unpaid",
  })
}

export async function updateOrderStripeSession(
  orderId: ObjectId,
  stripeSessionId: string,
  stripePaymentIntentId?: string
): Promise<void> {
  await ordersCollection.updateOne(
    { _id: { $in: idVariants(orderId) } as unknown as ObjectId },
    {
      $set: {
        stripeSessionId,
        ...(stripePaymentIntentId ? { stripePaymentIntentId } : {}),
        updatedAt: new Date(),
      },
    }
  )
}

export async function findOrdersByBuyer(params: {
  buyerEmail: string
  status?: OrderStatus
  page: number
  limit: number
}): Promise<{ orders: StoredOrder[]; total: number }> {
  const { buyerEmail, status, page, limit } = params
  const filter: Filter<StoredOrder> = { buyerEmail }
  if (status) {
    filter.status = status
  }

  const [total, orders] = await Promise.all([
    ordersCollection.countDocuments(filter),
    ordersCollection
      .find(filter, {
        sort: { createdAt: -1, _id: -1 },
        skip: (page - 1) * limit,
        limit,
      })
      .toArray(),
  ])

  return { orders, total }
}
