import { ObjectId } from "mongodb"

import type { BatchStatus } from "../../lib/db.ts"
import { validateImageFile } from "../../lib/imgbb.ts"
import { ApiError } from "../../shared/api-error.ts"

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/
const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 10
const MAX_LIMIT = 100

export type ValidatedBatchFields = {
  cropId: ObjectId
  title: string
  description: string
  district: string
  harvestDate: Date
  totalKg: number
  pricePerKg: number
  minOrderKg: number
  deliveryCharge: number
}

export type ValidatedBatchInput = ValidatedBatchFields & {
  image: File
}

export type ValidatedBatchUpdateInput = ValidatedBatchFields & {
  image?: File
}

export type TargetBatchStatus = "dispatched" | "delivered" | "cancelled"

function readRequiredText(
  formData: FormData,
  field: string,
  label: string,
  minLength = 1,
  maxLength = 2000
): string {
  const raw = formData.get(field)
  if (typeof raw !== "string") {
    throw new ApiError(400, `${label} is required`)
  }
  const trimmed = raw.trim()
  if (trimmed.length < minLength) {
    throw new ApiError(
      400,
      minLength === 1
        ? `${label} is required`
        : `${label} must be at least ${minLength} characters`
    )
  }
  if (trimmed.length > maxLength) {
    throw new ApiError(
      400,
      `${label} must not exceed ${maxLength} characters`
    )
  }
  return trimmed
}

function readNumber(formData: FormData, field: string, label: string): number {
  const raw = formData.get(field)
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new ApiError(400, `${label} is required`)
  }
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) {
    throw new ApiError(400, `${label} must be a valid number`)
  }
  return parsed
}

function validateBatchFields(formData: FormData): ValidatedBatchFields {
  const rawCropId = readRequiredText(formData, "cropId", "Crop", 1, 64)
  if (!OBJECT_ID_REGEX.test(rawCropId) || !ObjectId.isValid(rawCropId)) {
    throw new ApiError(400, "Invalid crop ID")
  }

  const title = readRequiredText(formData, "title", "Title", 3, 150)
  const description = readRequiredText(
    formData,
    "description",
    "Description",
    10,
    2000
  )
  const district = readRequiredText(formData, "district", "District", 1, 80)

  const rawHarvestDate = readRequiredText(
    formData,
    "harvestDate",
    "Harvest date",
    1,
    40
  )
  const harvestDate = new Date(rawHarvestDate)
  if (Number.isNaN(harvestDate.getTime())) {
    throw new ApiError(400, "Harvest date must be a valid date")
  }
  if (harvestDate.getTime() <= Date.now()) {
    throw new ApiError(400, "Harvest date must be in the future")
  }

  const totalKg = readNumber(formData, "totalKg", "Total kg")
  if (totalKg <= 0) {
    throw new ApiError(400, "Total kg must be greater than 0")
  }

  const pricePerKg = readNumber(formData, "pricePerKg", "Price per kg")
  if (pricePerKg <= 0) {
    throw new ApiError(400, "Price per kg must be greater than 0")
  }

  const minOrderField = formData.has("minOrderKg")
    ? "minOrderKg"
    : "minimumOrderKg"
  const minOrderKg = readNumber(formData, minOrderField, "Minimum order kg")
  if (minOrderKg <= 0) {
    throw new ApiError(400, "Minimum order kg must be greater than 0")
  }
  if (minOrderKg > totalKg) {
    throw new ApiError(
      400,
      "Minimum order kg cannot exceed total available kg"
    )
  }

  const deliveryCharge = readNumber(
    formData,
    "deliveryCharge",
    "Delivery charge"
  )
  if (deliveryCharge < 0) {
    throw new ApiError(400, "Delivery charge cannot be negative")
  }

  return {
    cropId: new ObjectId(rawCropId),
    title,
    description,
    district,
    harvestDate,
    totalKg,
    pricePerKg,
    minOrderKg,
    deliveryCharge,
  }
}

/**
 * Validates `multipart/form-data` fields for `POST /api/batches` before any
 * external ImageBB upload or database write runs.
 */
export function validateCreateBatchFormData(
  formData: FormData
): ValidatedBatchInput {
  const fields = validateBatchFields(formData)

  const rawImage = formData.get("image")
  if (!(rawImage instanceof File)) {
    throw new ApiError(400, "Batch image is required")
  }
  validateImageFile(rawImage)

  return {
    ...fields,
    image: rawImage,
  }
}

/**
 * Validates `multipart/form-data` fields for `PATCH /api/batches/:batchId`.
 * Image replacement is optional; if omitted, the existing image is kept.
 */
export function validateUpdateBatchFormData(
  formData: FormData
): ValidatedBatchUpdateInput {
  const fields = validateBatchFields(formData)
  const rawImage = formData.get("image")

  if (rawImage instanceof File && rawImage.size > 0) {
    validateImageFile(rawImage)
    return { ...fields, image: rawImage }
  }

  if (rawImage !== null && !(rawImage instanceof File)) {
    throw new ApiError(400, "Invalid batch image upload")
  }

  return fields
}

export function parseBatchObjectId(rawBatchId: unknown): ObjectId {
  if (
    typeof rawBatchId !== "string" ||
    !OBJECT_ID_REGEX.test(rawBatchId) ||
    !ObjectId.isValid(rawBatchId)
  ) {
    throw new ApiError(400, "Invalid batch ID")
  }

  return new ObjectId(rawBatchId)
}

export function parseBatchStatusTarget(rawBody: unknown): TargetBatchStatus {
  if (
    typeof rawBody !== "object" ||
    rawBody === null ||
    Array.isArray(rawBody) ||
    !("status" in rawBody)
  ) {
    throw new ApiError(400, "Target status is required")
  }

  const status = (rawBody as { status: unknown }).status
  if (
    status !== "dispatched" &&
    status !== "delivered" &&
    status !== "cancelled"
  ) {
    throw new ApiError(
      400,
      "Invalid target status. Allowed values: dispatched, delivered, cancelled"
    )
  }

  return status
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

export function parsePaginationQuery(query: Record<string, unknown>): {
  page: number
  limit: number
} {
  return {
    page: parsePositiveInt(query.page, "page number", DEFAULT_PAGE),
    limit: parsePositiveInt(query.limit, "limit", DEFAULT_LIMIT, MAX_LIMIT),
  }
}

export function parseBatchStatusFilter(
  value: unknown
): BatchStatus | undefined {
  if (value === undefined) return undefined
  if (
    value !== "open" &&
    value !== "dispatched" &&
    value !== "delivered" &&
    value !== "cancelled"
  ) {
    throw new ApiError(400, "Invalid batch status filter")
  }
  return value
}

export function parsePublicBatchQuery(query: Record<string, unknown>): {
  search?: string
  category?: string
  district?: string
  sort: "price-asc" | "price-desc" | "harvest-soonest"
  page: number
  limit: number
} {
  const search =
    typeof query.search === "string" && query.search.trim().length > 0
      ? query.search.trim().slice(0, 100)
      : undefined
  const category =
    typeof query.category === "string" && query.category.trim().length > 0
      ? query.category.trim()
      : undefined
  const district =
    typeof query.district === "string" && query.district.trim().length > 0
      ? query.district.trim()
      : undefined

  const rawSort = query.sort
  const sort =
    rawSort === "price-asc" ||
    rawSort === "price-desc" ||
    rawSort === "harvest-soonest"
      ? rawSort
      : "harvest-soonest"

  const rawPage = Number(query.page)
  const page =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1

  const rawLimit = Number(query.limit)
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(50, Math.floor(rawLimit))
      : 9

  return { search, category, district, sort, page, limit }
}
