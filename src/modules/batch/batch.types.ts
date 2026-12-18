import type { ObjectId } from "mongodb"

import type {
  BatchStatus,
  OrderStatus,
  PaymentStatus,
  StoredBatch,
} from "../../lib/db.ts"
import type { PaginationMeta } from "../../shared/api-response.ts"

export type OperatorBatchSummary = StoredBatch & {
  soldKg: number
  confirmedOrdersCount: number
  canDelete: boolean
}

export type OperatorBatchListParams = {
  operatorEmail?: string
  status?: BatchStatus
  search?: string
  page: number
  limit: number
}

export type OperatorBatchListResult = {
  batches: OperatorBatchSummary[]
  pagination: PaginationMeta
}

export type BatchOrderItem = {
  _id: ObjectId
  batchId: ObjectId
  buyerName: string
  quantityKg: number
  totalAmount: number
  status: OrderStatus
  paymentStatus: PaymentStatus
  createdAt: Date
}

export type BatchOrderListResult = {
  orders: BatchOrderItem[]
  pagination: PaginationMeta
}

export type BatchStatusUpdateResult = {
  batch: StoredBatch
  updatedOrdersCount: number
  refundPendingOrdersCount: number
}

export type PublicBatchSort = "price-asc" | "price-desc" | "harvest-soonest"

export type PublicBatchQueryParams = {
  search?: string
  category?: string
  district?: string
  sort: PublicBatchSort
  page: number
  limit: number
}

export type PublicBatchListResult = {
  batches: StoredBatch[]
  total: number
  page: number
  totalPages: number
}

export type PublicBatchDetail = StoredBatch & {
  operatorDistrict?: string | null
}
