import {
  batchesCollection,
  ordersCollection,
  paymentsCollection,
  users,
  type BatchStatus,
  type OrderStatus,
} from "../../lib/db.ts"
import type {
  AdminDashboardStats,
  BatchStatusBreakdown,
  MonthlyTrendPoint,
  OperatorDashboardStats,
  OrderStatusBreakdown,
  RecentBatchSummary,
  RecentOrderSummary,
  RecentTransactionSummary,
  UserDashboardStats,
} from "./dashboard.types.ts"

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

function emptyBatchBreakdown(): BatchStatusBreakdown {
  return { open: 0, dispatched: 0, delivered: 0, cancelled: 0 }
}

function emptyOrderBreakdown(): OrderStatusBreakdown {
  return {
    pending: 0,
    confirmed: 0,
    dispatched: 0,
    delivered: 0,
    failed: 0,
    cancelled: 0,
  }
}

function getSixMonthWindowStart(): Date {
  const now = new Date()
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1))
}

function buildMonthlyTrends(
  paymentRows: Array<{ _id: { year: number; month: number }; amount: number }>,
  orderRows: Array<{ _id: { year: number; month: number }; orders: number }>
): MonthlyTrendPoint[] {
  if (paymentRows.length === 0 && orderRows.length === 0) {
    return []
  }

  const paymentMap = new Map<string, number>(
    paymentRows.map((row) => [`${row._id.year}-${row._id.month}`, row.amount])
  )
  const orderMap = new Map<string, number>(
    orderRows.map((row) => [`${row._id.year}-${row._id.month}`, row.orders])
  )

  const now = new Date()
  const points: MonthlyTrendPoint[] = []

  for (let offset = 5; offset >= 0; offset -= 1) {
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1)
    )
    const year = date.getUTCFullYear()
    const monthNum = date.getUTCMonth() + 1
    const key = `${year}-${monthNum}`
    points.push({
      month: `${MONTH_NAMES[date.getUTCMonth()]} ${String(year).slice(-2)}`,
      amount: paymentMap.get(key) ?? 0,
      orders: orderMap.get(key) ?? 0,
    })
  }

  return points
}

type PaymentDoc = {
  _id: unknown
  tranId: string
  cropName: string
  amount: number
  status: "VALID" | "FAILED" | "CANCELLED"
  cardType: string
  createdAt: Date
}

function mapRecentOrders(
  docs: Array<{
    _id: unknown
    batchTitle: string
    cropName: string
    buyerName: string
    quantityKg: number
    totalAmount: number
    status: OrderStatus
    paymentStatus: "unpaid" | "paid" | "refund_pending"
    createdAt: Date
  }>
): RecentOrderSummary[] {
  return docs.map((doc) => ({
    _id: String(doc._id),
    batchTitle: doc.batchTitle,
    cropName: doc.cropName,
    buyerName: doc.buyerName,
    quantityKg: doc.quantityKg,
    totalAmount: doc.totalAmount,
    status: doc.status,
    paymentStatus: doc.paymentStatus,
    createdAt: doc.createdAt,
  }))
}

function mapRecentTransactions(docs: PaymentDoc[]): RecentTransactionSummary[] {
  return docs.map((doc) => ({
    _id: String(doc._id),
    tranId: doc.tranId,
    cropName: doc.cropName,
    amount: doc.amount,
    status: doc.status,
    cardType: doc.cardType,
    createdAt: doc.createdAt,
  }))
}

/** Global marketplace aggregations for the Admin dashboard. */
export async function aggregateAdminDashboard(): Promise<AdminDashboardStats> {
  const windowStart = getSixMonthWindowStart()

  const [
    userGroups,
    batchGroups,
    orderGroups,
    revenueAgg,
    monthlyPayments,
    monthlyOrders,
    recentOrderDocs,
    recentPaymentDocs,
  ] = await Promise.all([
    users
      .aggregate<{
        _id: { role: string; isVerified: boolean }
        count: number
      }>([
        {
          $group: {
            _id: { role: "$role", isVerified: "$isVerified" },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    batchesCollection
      .aggregate<{ _id: BatchStatus; count: number }>([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray(),
    ordersCollection
      .aggregate<{ _id: OrderStatus; count: number }>([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray(),
    paymentsCollection
      .aggregate<{ totalRevenue: number; validPaymentsCount: number }>([
        { $match: { status: "VALID" } },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: "$amount" },
            validPaymentsCount: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    paymentsCollection
      .aggregate<{ _id: { year: number; month: number }; amount: number }>([
        { $match: { status: "VALID", createdAt: { $gte: windowStart } } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            amount: { $sum: "$amount" },
          },
        },
      ])
      .toArray(),
    ordersCollection
      .aggregate<{ _id: { year: number; month: number }; orders: number }>([
        { $match: { createdAt: { $gte: windowStart } } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            orders: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    ordersCollection
      .find(
        {},
        {
          projection: {
            _id: 1,
            batchTitle: 1,
            cropName: 1,
            buyerName: 1,
            quantityKg: 1,
            totalAmount: 1,
            status: 1,
            paymentStatus: 1,
            createdAt: 1,
          },
          sort: { createdAt: -1, _id: -1 },
          limit: 5,
        }
      )
      .toArray(),
    paymentsCollection
      .find<PaymentDoc>(
        {},
        {
          projection: {
            _id: 1,
            tranId: 1,
            cropName: 1,
            amount: 1,
            status: 1,
            cardType: 1,
            createdAt: 1,
          },
          sort: { createdAt: -1, _id: -1 },
          limit: 5,
        }
      )
      .toArray(),
  ])

  const userStats = {
    total: 0,
    customers: 0,
    operators: 0,
    admins: 0,
    verifiedOperators: 0,
    unverifiedOperators: 0,
  }
  for (const row of userGroups) {
    userStats.total += row.count
    if (row._id.role === "user") {
      userStats.customers += row.count
    } else if (row._id.role === "operator") {
      userStats.operators += row.count
      if (row._id.isVerified) {
        userStats.verifiedOperators += row.count
      } else {
        userStats.unverifiedOperators += row.count
      }
    } else if (row._id.role === "admin") {
      userStats.admins += row.count
    }
  }

  const batchByStatus = emptyBatchBreakdown()
  let totalBatches = 0
  for (const row of batchGroups) {
    if (row._id in batchByStatus) {
      batchByStatus[row._id] = row.count
    }
    totalBatches += row.count
  }

  const orderByStatus = emptyOrderBreakdown()
  let totalOrders = 0
  for (const row of orderGroups) {
    if (row._id in orderByStatus) {
      orderByStatus[row._id] = row.count
    }
    totalOrders += row.count
  }

  const rev = revenueAgg[0] ?? { totalRevenue: 0, validPaymentsCount: 0 }

  return {
    users: userStats,
    batches: {
      total: totalBatches,
      byStatus: batchByStatus,
    },
    orders: {
      total: totalOrders,
      byStatus: orderByStatus,
    },
    revenue: {
      totalRevenue: rev.totalRevenue,
      validPaymentsCount: rev.validPaymentsCount,
    },
    monthlyTrends: buildMonthlyTrends(monthlyPayments, monthlyOrders),
    recentOrders: mapRecentOrders(recentOrderDocs),
    recentTransactions: mapRecentTransactions(recentPaymentDocs),
  }
}

/** Operator-scoped aggregations for the Operator dashboard. */
export async function aggregateOperatorDashboard(
  operatorEmail: string,
  isVerified: boolean
): Promise<OperatorDashboardStats> {
  const windowStart = getSixMonthWindowStart()

  const [
    batchGroups,
    orderGroups,
    earningsAgg,
    monthlyPayments,
    monthlyOrders,
    recentBatchDocs,
    recentOrderDocs,
  ] = await Promise.all([
    batchesCollection
      .aggregate<{
        _id: BatchStatus
        count: number
        totalKg: number
        availableKg: number
      }>([
        { $match: { operatorEmail } },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            totalKg: { $sum: "$totalKg" },
            availableKg: { $sum: "$availableKg" },
          },
        },
      ])
      .toArray(),
    ordersCollection
      .aggregate<{ _id: OrderStatus; count: number }>([
        { $match: { operatorEmail } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray(),
    paymentsCollection
      .aggregate<{ totalEarnings: number; validPaymentsCount: number }>([
        { $match: { operatorEmail, status: "VALID" } },
        {
          $group: {
            _id: null,
            totalEarnings: { $sum: "$amount" },
            validPaymentsCount: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    paymentsCollection
      .aggregate<{ _id: { year: number; month: number }; amount: number }>([
        {
          $match: {
            operatorEmail,
            status: "VALID",
            createdAt: { $gte: windowStart },
          },
        },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            amount: { $sum: "$amount" },
          },
        },
      ])
      .toArray(),
    ordersCollection
      .aggregate<{ _id: { year: number; month: number }; orders: number }>([
        { $match: { operatorEmail, createdAt: { $gte: windowStart } } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            orders: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    batchesCollection
      .find(
        { operatorEmail },
        {
          projection: {
            _id: 1,
            title: 1,
            cropName: 1,
            totalKg: 1,
            availableKg: 1,
            pricePerKg: 1,
            status: 1,
            harvestDate: 1,
          },
          sort: { createdAt: -1, _id: -1 },
          limit: 5,
        }
      )
      .toArray(),
    ordersCollection
      .find(
        { operatorEmail },
        {
          projection: {
            _id: 1,
            batchTitle: 1,
            cropName: 1,
            buyerName: 1,
            quantityKg: 1,
            totalAmount: 1,
            status: 1,
            paymentStatus: 1,
            createdAt: 1,
          },
          sort: { createdAt: -1, _id: -1 },
          limit: 5,
        }
      )
      .toArray(),
  ])

  const batchByStatus = emptyBatchBreakdown()
  let totalBatches = 0
  let totalKg = 0
  let availableKg = 0

  for (const row of batchGroups) {
    if (row._id in batchByStatus) {
      batchByStatus[row._id] = row.count
    }
    totalBatches += row.count
    totalKg += row.totalKg
    availableKg += row.availableKg
  }

  const orderByStatus = emptyOrderBreakdown()
  let totalOrders = 0
  for (const row of orderGroups) {
    if (row._id in orderByStatus) {
      orderByStatus[row._id] = row.count
    }
    totalOrders += row.count
  }

  const earnings = earningsAgg[0] ?? {
    totalEarnings: 0,
    validPaymentsCount: 0,
  }

  const recentBatches: RecentBatchSummary[] = recentBatchDocs.map((doc) => ({
    _id: String(doc._id),
    title: doc.title,
    cropName: doc.cropName,
    totalKg: doc.totalKg,
    availableKg: doc.availableKg,
    soldKg: Math.max(0, doc.totalKg - doc.availableKg),
    pricePerKg: doc.pricePerKg,
    status: doc.status,
    harvestDate: doc.harvestDate,
  }))

  return {
    isVerified,
    batches: {
      total: totalBatches,
      byStatus: batchByStatus,
      totalKg,
      availableKg,
      soldKg: Math.max(0, totalKg - availableKg),
    },
    orders: {
      total: totalOrders,
      byStatus: orderByStatus,
    },
    earnings,
    monthlyTrends: buildMonthlyTrends(monthlyPayments, monthlyOrders),
    recentBatches,
    recentOrders: mapRecentOrders(recentOrderDocs),
  }
}

/** Buyer-scoped aggregations for the User dashboard. */
export async function aggregateUserDashboard(
  buyerEmail: string
): Promise<UserDashboardStats> {
  const windowStart = getSixMonthWindowStart()

  const [
    orderGroups,
    spendingAgg,
    monthlyPayments,
    monthlyOrders,
    recentOrderDocs,
    recentPaymentDocs,
  ] = await Promise.all([
    ordersCollection
      .aggregate<{ _id: OrderStatus; count: number; totalKg: number }>([
        { $match: { buyerEmail } },
        {
          $group: {
            _id: "$status",
            count: { $sum: 1 },
            totalKg: { $sum: "$quantityKg" },
          },
        },
      ])
      .toArray(),
    paymentsCollection
      .aggregate<{ totalSpending: number; validPaymentsCount: number }>([
        { $match: { buyerEmail, status: "VALID" } },
        {
          $group: {
            _id: null,
            totalSpending: { $sum: "$amount" },
            validPaymentsCount: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    paymentsCollection
      .aggregate<{ _id: { year: number; month: number }; amount: number }>([
        {
          $match: {
            buyerEmail,
            status: "VALID",
            createdAt: { $gte: windowStart },
          },
        },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            amount: { $sum: "$amount" },
          },
        },
      ])
      .toArray(),
    ordersCollection
      .aggregate<{ _id: { year: number; month: number }; orders: number }>([
        { $match: { buyerEmail, createdAt: { $gte: windowStart } } },
        {
          $group: {
            _id: {
              year: { $year: "$createdAt" },
              month: { $month: "$createdAt" },
            },
            orders: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    ordersCollection
      .find(
        { buyerEmail },
        {
          projection: {
            _id: 1,
            batchTitle: 1,
            cropName: 1,
            buyerName: 1,
            quantityKg: 1,
            totalAmount: 1,
            status: 1,
            paymentStatus: 1,
            createdAt: 1,
          },
          sort: { createdAt: -1, _id: -1 },
          limit: 5,
        }
      )
      .toArray(),
    paymentsCollection
      .find<PaymentDoc>(
        { buyerEmail },
        {
          projection: {
            _id: 1,
            tranId: 1,
            cropName: 1,
            amount: 1,
            status: 1,
            cardType: 1,
            createdAt: 1,
          },
          sort: { createdAt: -1, _id: -1 },
          limit: 5,
        }
      )
      .toArray(),
  ])

  const orderByStatus = emptyOrderBreakdown()
  let totalOrders = 0
  let totalKgPurchased = 0

  for (const row of orderGroups) {
    if (row._id in orderByStatus) {
      orderByStatus[row._id] = row.count
    }
    totalOrders += row.count
    if (
      row._id === "confirmed" ||
      row._id === "dispatched" ||
      row._id === "delivered"
    ) {
      totalKgPurchased += row.totalKg
    }
  }

  const spending = spendingAgg[0] ?? {
    totalSpending: 0,
    validPaymentsCount: 0,
  }

  return {
    orders: {
      total: totalOrders,
      byStatus: orderByStatus,
      totalKgPurchased,
    },
    spending,
    monthlyTrends: buildMonthlyTrends(monthlyPayments, monthlyOrders),
    recentOrders: mapRecentOrders(recentOrderDocs),
    recentTransactions: mapRecentTransactions(recentPaymentDocs),
  }
}
