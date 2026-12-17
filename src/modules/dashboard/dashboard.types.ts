import type { BatchStatus, OrderStatus, PaymentStatus } from "../../lib/db.ts"

export type MonthlyTrendPoint = {
  month: string
  amount: number
  orders: number
}

export type BatchStatusBreakdown = Record<BatchStatus, number>
export type OrderStatusBreakdown = Record<OrderStatus, number>

export type RecentOrderSummary = {
  _id: string
  batchTitle: string
  cropName: string
  buyerName: string
  quantityKg: number
  totalAmount: number
  status: OrderStatus
  paymentStatus: PaymentStatus
  createdAt: Date
}

export type RecentTransactionSummary = {
  _id: string
  tranId: string
  cropName: string
  amount: number
  status: "VALID" | "FAILED" | "CANCELLED"
  cardType: string
  createdAt: Date
}

export type RecentBatchSummary = {
  _id: string
  title: string
  cropName: string
  totalKg: number
  availableKg: number
  soldKg: number
  pricePerKg: number
  status: BatchStatus
  harvestDate: Date
}

export type AdminDashboardStats = {
  users: {
    total: number
    customers: number
    operators: number
    admins: number
    verifiedOperators: number
    unverifiedOperators: number
  }
  batches: {
    total: number
    byStatus: BatchStatusBreakdown
  }
  orders: {
    total: number
    byStatus: OrderStatusBreakdown
  }
  revenue: {
    totalRevenue: number
    validPaymentsCount: number
  }
  monthlyTrends: MonthlyTrendPoint[]
  recentOrders: RecentOrderSummary[]
  recentTransactions: RecentTransactionSummary[]
}

export type OperatorDashboardStats = {
  isVerified: boolean
  batches: {
    total: number
    byStatus: BatchStatusBreakdown
    totalKg: number
    availableKg: number
    soldKg: number
  }
  orders: {
    total: number
    byStatus: OrderStatusBreakdown
  }
  earnings: {
    totalEarnings: number
    validPaymentsCount: number
  }
  monthlyTrends: MonthlyTrendPoint[]
  recentBatches: RecentBatchSummary[]
  recentOrders: RecentOrderSummary[]
}

export type UserDashboardStats = {
  orders: {
    total: number
    byStatus: OrderStatusBreakdown
    totalKgPurchased: number
  }
  spending: {
    totalSpending: number
    validPaymentsCount: number
  }
  monthlyTrends: MonthlyTrendPoint[]
  recentOrders: RecentOrderSummary[]
  recentTransactions: RecentTransactionSummary[]
}
