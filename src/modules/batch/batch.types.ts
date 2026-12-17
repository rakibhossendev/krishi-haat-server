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
  operatorEmail: string
  status?: BatchStatus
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
