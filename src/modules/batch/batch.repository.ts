import { ObjectId, type ClientSession, type Filter } from "mongodb"

import {
  batchesCollection,
  client,
  ordersCollection,
  users,
  type BatchStatus,
  type CropCategory,
  type StoredBatch,
} from "../../lib/db.ts"
import type {
  BatchOrderItem,
  BatchStatusUpdateResult,
  OperatorBatchListParams,
  OperatorBatchSummary,
  PublicBatchDetail,
  PublicBatchQueryParams,
} from "./batch.types.ts"

export type NewBatchDocument = Omit<StoredBatch, "_id">

export type UpdateOpenBatchFields = {
  cropId: ObjectId
  cropName: string
  category: CropCategory
  title: string
  description: string
  image: string
  district: string
  harvestDate: Date
  totalKg: number
  availableKg: number
  pricePerKg: number
  minOrderKg: number
  deliveryCharge: number
  updatedAt: Date
}

async function runInTransaction<T>(
  work: (session?: ClientSession) => Promise<T>
): Promise<T> {
  // When MongoClient is connected to Atlas (replica set), run atomically in a
  // multi-document transaction; unit tests with stubbed collections run inline.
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

/** Inserts a new harvest batch into the `batches` collection. */
export async function insertBatch(
  document: NewBatchDocument
): Promise<StoredBatch> {
  const _id = new ObjectId()
  const batch: StoredBatch = { _id, ...document }
  await batchesCollection.insertOne(batch)
  return batch
}

function idVariants(id: ObjectId | string): Array<ObjectId | string> {
  const hex = typeof id === "string" ? id : id.toHexString()
  return ObjectId.isValid(hex) ? [new ObjectId(hex), hex] : [hex]
}

/** Finds a single batch by ObjectId (matching both ObjectId and string `_id`). */
export async function findBatchById(
  batchId: ObjectId
): Promise<StoredBatch | null> {
  return batchesCollection.findOne({
    _id: { $in: idVariants(batchId) } as unknown as ObjectId,
  })
}

/** Counts confirmed orders for a batch in the `orders` collection. */
export async function countConfirmedOrdersForBatch(
  batchId: ObjectId
): Promise<number> {
  return ordersCollection.countDocuments({
    batchId: { $in: idVariants(batchId) } as unknown as ObjectId,
    status: "confirmed",
  })
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * Pages through batches (optionally scoped by `operatorEmail`, `status`, or
 * `search`, newest first) and attaches `soldKg`, `confirmedOrdersCount`, and
 * `canDelete`. Reused by both Operator My Batches and Admin All Batches.
 */
export async function findBatchesWithStats(
  params: OperatorBatchListParams
): Promise<{ batches: OperatorBatchSummary[]; total: number }> {
  const { operatorEmail, status, search, page, limit } = params
  const filter: Filter<StoredBatch> = {}
  if (operatorEmail) {
    filter.operatorEmail = operatorEmail
  }
  if (status) {
    filter.status = status
  }
  if (search) {
    const pattern = escapeRegExp(search)
    filter.$or = [
      { title: { $regex: pattern, $options: "i" } },
      { cropName: { $regex: pattern, $options: "i" } },
      { operatorName: { $regex: pattern, $options: "i" } },
      { farmName: { $regex: pattern, $options: "i" } },
    ]
  }

  const [total, found] = await Promise.all([
    batchesCollection.countDocuments(filter),
    batchesCollection
      .find(filter, {
        sort: { createdAt: -1, _id: -1 },
        skip: (page - 1) * limit,
        limit,
      })
      .toArray(),
  ])

  if (found.length === 0) {
    return { batches: [], total }
  }

  const batchIds = found.flatMap((batch) => idVariants(batch._id))
  const confirmedCounts = await ordersCollection
    .aggregate<{ _id: ObjectId | string; count: number }>([
      { $match: { batchId: { $in: batchIds }, status: "confirmed" } },
      { $group: { _id: "$batchId", count: { $sum: 1 } } },
    ])
    .toArray()

  const countMap = new Map<string, number>(
    confirmedCounts.map((row) => [String(row._id), row.count])
  )

  const batches: OperatorBatchSummary[] = found.map((batch) => {
    const confirmedOrdersCount = countMap.get(String(batch._id)) ?? 0
    const soldKg = Math.max(0, batch.totalKg - batch.availableKg)
    return {
      ...batch,
      soldKg,
      confirmedOrdersCount,
      canDelete: batch.status === "open" && confirmedOrdersCount === 0,
    }
  })

  return { batches, total }
}

/**
 * Atomically updates an open batch owned by `operatorEmail`. Returns `null` if
 * the batch is no longer `open` or ownership does not match.
 */
export async function updateOpenBatch(
  batchId: ObjectId,
  operatorEmail: string,
  fields: UpdateOpenBatchFields
): Promise<StoredBatch | null> {
  return batchesCollection.findOneAndUpdate(
    {
      _id: { $in: idVariants(batchId) } as unknown as ObjectId,
      operatorEmail,
      status: "open",
    },
    { $set: fields },
    { returnDocument: "after" }
  )
}

/**
 * Deletes an open batch owned by `operatorEmail` without touching historical
 * orders or payment records.
 */
export async function deleteOpenBatch(
  batchId: ObjectId,
  operatorEmail: string
): Promise<StoredBatch | null> {
  return batchesCollection.findOneAndDelete({
    _id: { $in: idVariants(batchId) } as unknown as ObjectId,
    operatorEmail,
    status: "open",
  })
}

/**
 * Atomically transitions a batch status and cascades the matching order updates
 * inside a MongoDB transaction (when connected to a replica set).
 */
export async function transitionBatchStatusWithOrders(
  batchId: ObjectId,
  operatorEmail: string,
  fromStatus: BatchStatus,
  toStatus: "dispatched" | "delivered" | "cancelled"
): Promise<BatchStatusUpdateResult | null> {
  const now = new Date()

  return runInTransaction(async (session) => {
    const sessionOpt = session ? { session } : undefined

    const batchIdFilter = {
      $in: idVariants(batchId),
    } as unknown as ObjectId

    const updatedBatch = await batchesCollection.findOneAndUpdate(
      { _id: batchIdFilter, operatorEmail, status: fromStatus },
      { $set: { status: toStatus, updatedAt: now } },
      { returnDocument: "after", ...sessionOpt }
    )

    if (!updatedBatch) {
      return null
    }

    let updatedOrdersCount = 0
    let refundPendingOrdersCount = 0

    if (toStatus === "dispatched") {
      const res = await ordersCollection.updateMany(
        { batchId: batchIdFilter, status: "confirmed" },
        { $set: { status: "dispatched", updatedAt: now } },
        sessionOpt
      )
      updatedOrdersCount = res.modifiedCount
    } else if (toStatus === "delivered") {
      const res = await ordersCollection.updateMany(
        { batchId: batchIdFilter, status: "dispatched" },
        { $set: { status: "delivered", updatedAt: now } },
        sessionOpt
      )
      updatedOrdersCount = res.modifiedCount
    } else if (toStatus === "cancelled") {
      // Paid orders become refund_pending; payment records stay untouched.
      const paidRes = await ordersCollection.updateMany(
        {
          batchId: batchIdFilter,
          paymentStatus: "paid",
          status: { $in: ["confirmed", "pending"] },
        },
        {
          $set: {
            status: "cancelled",
            paymentStatus: "refund_pending",
            updatedAt: now,
          },
        },
        sessionOpt
      )
      refundPendingOrdersCount = paidRes.modifiedCount

      const unpaidRes = await ordersCollection.updateMany(
        {
          batchId: batchIdFilter,
          status: "pending",
          paymentStatus: { $ne: "paid" },
        },
        { $set: { status: "cancelled", updatedAt: now } },
        sessionOpt
      )
      updatedOrdersCount = paidRes.modifiedCount + unpaidRes.modifiedCount
    }

    return {
      batch: updatedBatch,
      updatedOrdersCount,
      refundPendingOrdersCount,
    }
  })
}

const ORDER_PROJECTION = {
  _id: 1,
  batchId: 1,
  buyerName: 1,
  quantityKg: 1,
  totalAmount: 1,
  status: 1,
  paymentStatus: 1,
  createdAt: 1,
} as const

/**
 * Pages through orders for a specific batch (newest first), excluding
 * unnecessary sensitive buyer fields.
 */
export async function findBatchOrders(
  batchId: ObjectId,
  page: number,
  limit: number
): Promise<{ orders: BatchOrderItem[]; total: number }> {
  const filter = {
    batchId: { $in: idVariants(batchId) } as unknown as ObjectId,
  }

  const [total, orders] = await Promise.all([
    ordersCollection.countDocuments(filter),
    ordersCollection
      .find(filter, {
        projection: ORDER_PROJECTION,
        sort: { createdAt: -1, _id: -1 },
        skip: (page - 1) * limit,
        limit,
      })
      .toArray(),
  ])

  return { orders, total }
}

/**
 * Public marketplace query: always `status: "open"`, with server-side search
 * (title/cropName), category & district filters, sort, and pagination.
 */
export async function findPublicBatches(
  params: PublicBatchQueryParams
): Promise<{ batches: StoredBatch[]; total: number }> {
  const { search, category, district, sort, page, limit } = params
  const filter: Filter<StoredBatch> = { status: "open" }

  if (category) {
    filter.category = category as CropCategory
  }
  if (district) {
    filter.district = district
  }
  if (search) {
    const pattern = escapeRegExp(search)
    filter.$or = [
      { title: { $regex: pattern, $options: "i" } },
      { cropName: { $regex: pattern, $options: "i" } },
    ]
  }

  const sortBy: Record<string, 1 | -1> =
    sort === "price-asc"
      ? { pricePerKg: 1, _id: 1 }
      : sort === "price-desc"
        ? { pricePerKg: -1, _id: -1 }
        : { harvestDate: 1, _id: 1 }

  const [total, batches] = await Promise.all([
    batchesCollection.countDocuments(filter),
    batchesCollection
      .find(filter, {
        sort: sortBy,
        skip: (page - 1) * limit,
        limit,
      })
      .toArray(),
  ])

  return { batches, total }
}

/**
 * Fetches a single batch for the public details page along with the
 * operator's district from the `user` collection.
 */
export async function findPublicBatchById(
  batchId: ObjectId
): Promise<PublicBatchDetail | null> {
  const batch = await findBatchById(batchId)
  if (!batch) return null

  const operatorUser = await users.findOne(
    { email: batch.operatorEmail },
    { projection: { district: 1 } }
  )

  return {
    ...batch,
    operatorDistrict: operatorUser?.district ?? batch.district,
  }
}
