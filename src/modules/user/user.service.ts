import { ApiError } from "../../shared/api-error.ts"
import type { PaginationMeta } from "../../shared/api-response.ts"
import {
  findUsers,
  type UserSummary,
  type UserRole,
} from "./user.repository.ts"

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 10
const MAX_LIMIT = 100

export type UserListResult = {
  users: UserSummary[]
  pagination: PaginationMeta
}

/**
 * Validates the query string and pages through the user collection.
 * Throws ApiError(400) for anything invalid — the repository only ever
 * receives clean, typed parameters.
 */
export async function getUsers(
  query: Record<string, unknown>
): Promise<UserListResult> {
  const role = parseRole(query.role)
  const page = parseInteger(query.page, "page number", DEFAULT_PAGE)
  const limit = parseInteger(query.limit, "limit", DEFAULT_LIMIT, MAX_LIMIT)
  const search = parseSearch(query.search)

  const { users, total } = await findUsers({ search, role, page, limit })

  return {
    users,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  }
}

function parseRole(value: unknown): UserRole | undefined {
  if (value === undefined) {
    return undefined
  }

  if (typeof value !== "string" || !isUserRole(value)) {
    throw new ApiError(400, "Invalid user role")
  }

  return value
}

function parseInteger(
  value: unknown,
  label: string,
  fallback: number,
  max?: number
): number {
  if (value === undefined) {
    return fallback
  }

  if (typeof value !== "string") {
    throw new ApiError(400, `Invalid ${label}`)
  }

  const parsed = Number(value)
  const outOfRange =
    !Number.isInteger(parsed) ||
    parsed < 1 ||
    (max !== undefined && parsed > max)

  if (outOfRange) {
    throw new ApiError(400, `Invalid ${label}`)
  }

  return parsed
}

function parseSearch(value: unknown): string | undefined {
  if (value === undefined) {
    return undefined
  }

  if (typeof value !== "string") {
    throw new ApiError(400, "Invalid search parameter")
  }

  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function isUserRole(value: string): value is UserRole {
  return value === "admin" || value === "operator" || value === "user"
}
