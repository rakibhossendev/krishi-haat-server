import type { PaymentRecordStatus, StoredPayment } from "../../lib/db.ts"
import { ApiError } from "../../shared/api-error.ts"
import type { PaginationMeta } from "../../shared/api-response.ts"
import { findAdminPayments } from "./payment.repository.ts"

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 10
const MAX_LIMIT = 100

export type AdminPaymentListResult = {
  payments: StoredPayment[]
  totalValidRevenue: number
  pagination: PaginationMeta
}

function parsePaymentStatus(value: unknown): PaymentRecordStatus | undefined {
  if (value === undefined) return undefined
  if (value === "VALID" || value === "FAILED" || value === "CANCELLED") {
    return value
  }
  throw new ApiError(400, "Invalid payment status filter")
}

function parsePositiveInt(
  value: unknown,
  label: string,
  fallback: number,
  max?: number
): number {
  if (value === undefined) return fallback
  if (typeof value !== "string") {
    throw new ApiError(400, `Invalid ${label}`)
  }
  const parsed = Number(value)
  if (
    !Number.isInteger(parsed) ||
    parsed < 1 ||
    (max !== undefined && parsed > max)
  ) {
    throw new ApiError(400, `Invalid ${label}`)
  }
  return parsed
}

/** Lists all payment transactions + total VALID revenue for Admin. */
export async function getAdminPayments(
  query: Record<string, unknown>
): Promise<AdminPaymentListResult> {
  const status = parsePaymentStatus(query.status)
  const page = parsePositiveInt(query.page, "page number", DEFAULT_PAGE)
  const limit = parsePositiveInt(query.limit, "limit", DEFAULT_LIMIT, MAX_LIMIT)
  const search =
    typeof query.search === "string" && query.search.trim().length > 0
      ? query.search.trim()
      : undefined

  const { payments, total, totalValidRevenue } = await findAdminPayments({
    status,
    search,
    page,
    limit,
  })

  return {
    payments,
    totalValidRevenue,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  }
}
