import { ObjectId, type ClientSession, type Filter } from "mongodb"

import {
  batchesCollection,
  client,
  ordersCollection,
  paymentsCollection,
  type PaymentRecordStatus,
  type StoredOrder,
  type StoredPayment,
} from "../../lib/db.ts"

export type AdminPaymentListParams = {
  status?: PaymentRecordStatus
  search?: string
  page: number
  limit: number
}

export type AdminPaymentListRepoResult = {
  payments: StoredPayment[]
  total: number
  totalValidRevenue: number
}

export type NewPaymentDocument = Omit<StoredPayment, "_id">

function idVariants(id: ObjectId | string): Array<ObjectId | string> {
  const hex = typeof id === "string" ? id : id.toHexString()
  return ObjectId.isValid(hex) ? [new ObjectId(hex), hex] : [hex]
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

async function runInTransaction<T>(
  work: (session?: ClientSession) => Promise<T>
): Promise<T> {
  const hasConnectedTopology = Boolean(
    (client as unknown as { topology?: unknown }).topology
  )
  if (!hasConnectedTopology) {
    return work(undefined)
  }

  const session = client.startSession()
  try {
    let result!: T
    await session.withTransaction(async () => {
      result = await work(session)
    })
    return result
  } finally {
    await session.endSession()
  }
}

export async function findOrderById(
  orderId: ObjectId
): Promise<StoredOrder | null> {
  return ordersCollection.findOne({
    _id: { $in: idVariants(orderId) } as unknown as ObjectId,
  })
}

export async function findOrderByTranId(
  tranId: string
): Promise<StoredOrder | null> {
  return ordersCollection.findOne({ tranId })
}

export async function findOrderByStripeSessionId(
  stripeSessionId: string
): Promise<StoredOrder | null> {
  return ordersCollection.findOne({ stripeSessionId })
}

export async function findValidPaymentByOrderIdOrValId(
  orderId: ObjectId,
  valId?: string
): Promise<StoredPayment | null> {
  const orFilters: Array<Filter<StoredPayment>> = [
    { orderId: { $in: idVariants(orderId) } as unknown as ObjectId, status: "VALID" },
  ]
  if (valId) {
    orFilters.push({ valId, status: "VALID" })
  }
  return paymentsCollection.findOne({ $or: orFilters })
}

/**
 * Challenge 4 + S9: Inside a MongoDB transaction, records the VALID payment,
 * atomically decrements `batches.availableKg` ONLY when `status === "open"` and
 * `availableKg >= order.quantityKg`, and sets the order to either
 * `confirmed`/`paid` or `cancelled`/`refund_pending` (preserving the VALID
 * payment record when oversold).
 */
export async function confirmPaymentAndDecrementStock(params: {
  order: StoredOrder
  valId: string
  cardType: string
  amount: number
  currency: string
  stripeSessionId?: string
  stripePaymentIntentId?: string
  stripeEventId?: string
}): Promise<{
  outcome:
    | "confirmed"
    | "sold_out"
    | "already_processed"
    | "ineligible_order"
}> {
  const {
    order,
    valId,
    cardType,
    amount,
    currency,
    stripeSessionId,
    stripePaymentIntentId,
    stripeEventId,
  } = params
  const now = new Date()

  return runInTransaction(async (session) => {
    const sessionOpt = session ? { session } : undefined

    const currentOrder = await ordersCollection.findOne(
      { _id: { $in: idVariants(order._id) } as unknown as ObjectId },
      sessionOpt
    )
    if (!currentOrder) {
      return { outcome: "ineligible_order" }
    }

    if (
      stripeEventId &&
      currentOrder.processedStripeEventIds?.includes(stripeEventId)
    ) {
      return { outcome: "already_processed" }
    }

    // Idempotency check inside transaction
    const existingValid = await paymentsCollection.findOne(
      {
        $or: [
          {
            orderId: { $in: idVariants(order._id) } as unknown as ObjectId,
            status: "VALID",
          },
          { valId, status: "VALID" },
          ...(stripeEventId ? [{ stripeEventId }] : []),
        ],
      },
      sessionOpt
    )
    if (existingValid) {
      return { outcome: "already_processed" }
    }

    // Never mark cancelled/failed/non-pending orders as paid
    if (currentOrder.status !== "pending") {
      return { outcome: "ineligible_order" }
    }

    const paymentDoc: StoredPayment = {
      _id: new ObjectId(),
      orderId: order._id,
      batchId: order.batchId,
      tranId: order.tranId,
      valId,
      ...(stripeSessionId ? { stripeSessionId } : {}),
      ...(stripePaymentIntentId ? { stripePaymentIntentId } : {}),
      ...(stripeEventId ? { stripeEventId } : {}),
      amount,
      currency,
      status: "VALID",
      cardType,
      buyerEmail: order.buyerEmail,
      operatorEmail: order.operatorEmail,
      cropName: order.cropName,
      createdAt: now,
    }
    await paymentsCollection.insertOne(paymentDoc, sessionOpt)

    // Atomic conditional decrement (Challenge 4: never read-modify-write)
    const decrementedBatch = await batchesCollection.findOneAndUpdate(
      {
        _id: { $in: idVariants(order.batchId) } as unknown as ObjectId,
        status: "open",
        availableKg: { $gte: order.quantityKg },
      },
      {
        $inc: { availableKg: -order.quantityKg },
        $set: { updatedAt: now },
      },
      { returnDocument: "after", ...sessionOpt }
    )

    const stripeRefs = {
      ...(stripeSessionId ? { stripeSessionId } : {}),
      ...(stripePaymentIntentId ? { stripePaymentIntentId } : {}),
    }

    if (!decrementedBatch) {
      await ordersCollection.updateOne(
        { _id: { $in: idVariants(order._id) } as unknown as ObjectId },
        {
          $set: {
            status: "cancelled",
            paymentStatus: "refund_pending",
            ...stripeRefs,
            updatedAt: now,
          },
          ...(stripeEventId
            ? { $addToSet: { processedStripeEventIds: stripeEventId } }
            : {}),
        },
        sessionOpt
      )
      return { outcome: "sold_out" }
    }

    await ordersCollection.updateOne(
      { _id: { $in: idVariants(order._id) } as unknown as ObjectId },
      {
        $set: {
          status: "confirmed",
          paymentStatus: "paid",
          ...stripeRefs,
          updatedAt: now,
        },
        ...(stripeEventId
          ? { $addToSet: { processedStripeEventIds: stripeEventId } }
          : {}),
      },
      sessionOpt
    )

    return { outcome: "confirmed" }
  })
}

/**
 * Records a FAILED or CANCELLED payment attempt and marks a pending order as
 * `failed` without touching `availableKg` or already-confirmed orders.
 */
export async function recordUnsuccessfulPayment(params: {
  order: StoredOrder
  status: "FAILED" | "CANCELLED"
  cardType?: string
  stripeSessionId?: string
  stripePaymentIntentId?: string
  stripeEventId?: string
}): Promise<void> {
  const {
    order,
    status,
    cardType,
    stripeSessionId,
    stripePaymentIntentId,
    stripeEventId,
  } = params
  const now = new Date()

  await runInTransaction(async (session) => {
    const sessionOpt = session ? { session } : undefined

    // Never overwrite a confirmed/paid order
    const currentOrder = await ordersCollection.findOne(
      { _id: { $in: idVariants(order._id) } as unknown as ObjectId },
      sessionOpt
    )
    if (!currentOrder || currentOrder.status !== "pending") {
      return
    }
    if (
      stripeEventId &&
      currentOrder.processedStripeEventIds?.includes(stripeEventId)
    ) {
      return
    }

    await paymentsCollection.insertOne(
      {
        _id: new ObjectId(),
        orderId: order._id,
        batchId: order.batchId,
        tranId: order.tranId,
        ...(stripeSessionId ? { stripeSessionId } : {}),
        ...(stripePaymentIntentId ? { stripePaymentIntentId } : {}),
        ...(stripeEventId ? { stripeEventId } : {}),
        amount: order.totalAmount,
        currency: "BDT",
        status,
        cardType: cardType ?? "Stripe",
        buyerEmail: order.buyerEmail,
        operatorEmail: order.operatorEmail,
        cropName: order.cropName,
        createdAt: now,
      },
      sessionOpt
    )

    await ordersCollection.updateOne(
      {
        _id: { $in: idVariants(order._id) } as unknown as ObjectId,
        status: "pending",
      },
      {
        $set: { status: "failed", updatedAt: now },
        ...(stripeEventId
          ? { $addToSet: { processedStripeEventIds: stripeEventId } }
          : {}),
      },
      sessionOpt
    )
  })
}

export async function recordRefundEvent(params: {
  order: StoredOrder
  stripeEventId: string
}): Promise<void> {
  const { order, stripeEventId } = params
  if (order.processedStripeEventIds?.includes(stripeEventId)) {
    return
  }
  await ordersCollection.updateOne(
    { _id: { $in: idVariants(order._id) } as unknown as ObjectId },
    {
      $set: {
        paymentStatus: "refund_pending",
        updatedAt: new Date(),
      },
      $addToSet: { processedStripeEventIds: stripeEventId },
    }
  )
}

/** Lists paginated payment history for the authenticated buyer. */
export async function findBuyerPayments(
  buyerEmail: string,
  page: number,
  limit: number
): Promise<{ payments: StoredPayment[]; total: number }> {
  const filter: Filter<StoredPayment> = { buyerEmail }

  const [total, payments] = await Promise.all([
    paymentsCollection.countDocuments(filter),
    paymentsCollection
      .find(filter, {
        sort: { createdAt: -1, _id: -1 },
        skip: (page - 1) * limit,
        limit,
      })
      .toArray(),
  ])

  return { payments, total }
}

/**
 * Queries `payments` with optional status/search filters + pagination, and
 * aggregates `totalValidRevenue` strictly over `status: "VALID"` records.
 */
export async function findAdminPayments(
  params: AdminPaymentListParams
): Promise<AdminPaymentListRepoResult> {
  const { status, search, page, limit } = params
  const filter: Filter<StoredPayment> = {}

  if (status) {
    filter.status = status
  }

  if (search) {
    const pattern = escapeRegExp(search)
    filter.$or = [
      { tranId: { $regex: pattern, $options: "i" } },
      { buyerEmail: { $regex: pattern, $options: "i" } },
      { operatorEmail: { $regex: pattern, $options: "i" } },
      { cropName: { $regex: pattern, $options: "i" } },
    ]
  }

  const [total, payments, revenueAgg] = await Promise.all([
    paymentsCollection.countDocuments(filter),
    paymentsCollection
      .find(filter, {
        sort: { createdAt: -1, _id: -1 },
        skip: (page - 1) * limit,
        limit,
      })
      .toArray(),
    paymentsCollection
      .aggregate<{ totalValidRevenue: number }>([
        { $match: { status: "VALID" } },
        { $group: { _id: null, totalValidRevenue: { $sum: "$amount" } } },
      ])
      .toArray(),
  ])

  return {
    payments,
    total,
    totalValidRevenue: revenueAgg[0]?.totalValidRevenue ?? 0,
  }
}
