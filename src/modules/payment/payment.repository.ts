import type { Filter } from "mongodb"

import {
  paymentsCollection,
  type PaymentRecordStatus,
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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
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
