import { ObjectId } from "mongodb"
import { uploadImageToImgBB, validateImageFile } from "../../lib/imgbb.ts"
import { ApiError } from "../../shared/api-error.ts"
import type { PaginationMeta } from "../../shared/api-response.ts"
import {
  deleteUserById,
  findUserByEmail,
  findUserById,
  findUsers,
  hasUserBusinessReferences,
  updateOperatorVerification,
  updateUserProfileByEmail,
  type ProfileUpdateFields,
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

const FORBIDDEN_PROFILE_FIELDS = new Set([
  "email",
  "role",
  "isVerified",
  "emailVerified",
  "_id",
])

/** Returns the authenticated user's safe profile from MongoDB. */
export async function getMyProfile(
  email: string | undefined
): Promise<UserSummary> {
  if (!email) {
    throw new ApiError(401, "Unauthorized")
  }

  const user = await findUserByEmail(email)
  if (!user) {
    throw new ApiError(404, "User not found")
  }

  return user
}

function readOptionalTextField(
  source: FormData | Record<string, unknown>,
  key: string,
  maxLength: number
): string | undefined {
  const raw = source instanceof FormData ? source.get(key) : source[key]
  if (raw === null || raw === undefined) return undefined
  if (typeof raw !== "string") {
    throw new ApiError(400, `${key} must be a string`)
  }
  const trimmed = raw.trim()
  if (trimmed.length > maxLength) {
    throw new ApiError(400, `${key} must not exceed ${maxLength} characters`)
  }
  return trimmed
}

/**
 * Updates the authenticated user's editable profile fields (`name`, `phone`,
 * `district`, `address`, optional `image` via ImageBB, and `farmName` for
 * operators). Rejects attempts to modify `email`, `role`, or `isVerified`.
 */
export async function updateMyProfile(
  email: string | undefined,
  payload: FormData | Record<string, unknown>
): Promise<UserSummary> {
  const existing = await getMyProfile(email)

  const keys =
    payload instanceof FormData
      ? Array.from(payload.keys())
      : Object.keys(payload)
  for (const key of keys) {
    if (FORBIDDEN_PROFILE_FIELDS.has(key)) {
      throw new ApiError(400, `Field "${key}" cannot be modified`)
    }
  }

  const updates: ProfileUpdateFields = {
    updatedAt: new Date(),
  }

  const name = readOptionalTextField(payload, "name", 100)
  if (name !== undefined) {
    if (name.length < 2) {
      throw new ApiError(400, "Name must be at least 2 characters")
    }
    updates.name = name
  }

  const phone = readOptionalTextField(payload, "phone", 30)
  if (phone !== undefined) {
    updates.phone = phone.length > 0 ? phone : null
  }

  const district = readOptionalTextField(payload, "district", 80)
  if (district !== undefined) {
    updates.district = district.length > 0 ? district : null
  }

  const address = readOptionalTextField(payload, "address", 300)
  if (address !== undefined) {
    updates.address = address.length > 0 ? address : null
  }

  const farmName = readOptionalTextField(payload, "farmName", 120)
  if (farmName !== undefined) {
    if (existing.role === "operator") {
      if (farmName.length === 0) {
        throw new ApiError(
          400,
          "Farm or group name is required for operator accounts"
        )
      }
      updates.farmName = farmName
    } else if (farmName.length > 0) {
      throw new ApiError(400, "Only operator accounts can set a farm name")
    }
  }

  if (payload instanceof FormData) {
    const rawImage = payload.get("image")
    if (rawImage instanceof File && rawImage.size > 0) {
      validateImageFile(rawImage)
      const uploaded = await uploadImageToImgBB(rawImage)
      updates.image = uploaded.url
    } else if (rawImage !== null && !(rawImage instanceof File)) {
      throw new ApiError(400, "Invalid profile image upload")
    }
  }

  const updated = await updateUserProfileByEmail(existing.email, updates)
  if (!updated) {
    throw new ApiError(404, "User not found")
  }

  return updated
}
