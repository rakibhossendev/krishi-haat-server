import { ObjectId } from "mongodb"
import { ApiError } from "../../shared/api-error.ts"
import type { PaginationMeta } from "../../shared/api-response.ts"
import {
  deleteUserById,
  findUserById,
  findUsers,
  hasUserBusinessReferences,
  updateOperatorVerification,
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

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/

function parseObjectId(rawUserId: unknown): ObjectId {
  if (
    typeof rawUserId !== "string" ||
    !OBJECT_ID_REGEX.test(rawUserId) ||
    !ObjectId.isValid(rawUserId)
  ) {
    throw new ApiError(400, "Invalid user ID")
  }

  return new ObjectId(rawUserId)
}

/**
 * Validates the target user ID and `isVerified` boolean, ensures the target
 * user exists and has role `"operator"`, and updates `isVerified` + `updatedAt`.
 */
export async function setOperatorVerification(
  rawUserId: unknown,
  rawBody: unknown
): Promise<UserSummary> {
  const userId = parseObjectId(rawUserId)

  if (
    typeof rawBody !== "object" ||
    rawBody === null ||
    Array.isArray(rawBody) ||
    !("isVerified" in rawBody) ||
    typeof (rawBody as { isVerified: unknown }).isVerified !== "boolean"
  ) {
    throw new ApiError(400, "isVerified must be a boolean")
  }

  const isVerified = (rawBody as { isVerified: boolean }).isVerified

  const existingUser = await findUserById(userId)
  if (!existingUser) {
    throw new ApiError(404, "Operator not found")
  }

  if (existingUser.role !== "operator") {
    throw new ApiError(400, "Only operator accounts can be verified")
  }

  if (existingUser.isVerified === isVerified) {
    return existingUser
  }

  const updatedUser = await updateOperatorVerification(userId, isVerified)
  if (!updatedUser) {
    throw new ApiError(404, "Operator not found")
  }

  return updatedUser
}

/**
 * Validates the target user ID, prevents self-deletion, refuses deletion if
 * business records reference the user, and deletes the user + auth sessions.
 */
export async function deleteUser(
  rawUserId: unknown,
  requesterEmail: string | undefined
): Promise<UserSummary> {
  const userId = parseObjectId(rawUserId)

  const existingUser = await findUserById(userId)
  if (!existingUser) {
    throw new ApiError(404, "User not found")
  }

  if (
    requesterEmail &&
    existingUser.email.toLowerCase() === requesterEmail.toLowerCase()
  ) {
    throw new ApiError(400, "You cannot delete your own account")
  }

  const hasReferences = await hasUserBusinessReferences(existingUser.email)
  if (hasReferences) {
    throw new ApiError(
      409,
      "Cannot delete user with existing batches, orders, or payment records"
    )
  }

  const deletedUser = await deleteUserById(userId)
  if (!deletedUser) {
    throw new ApiError(404, "User not found")
  }

  return deletedUser
}
