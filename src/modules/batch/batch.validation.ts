import { ObjectId } from "mongodb"

import { validateImageFile } from "../../lib/imgbb.ts"
import { ApiError } from "../../shared/api-error.ts"

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/

export type ValidatedBatchInput = {
  cropId: ObjectId
  title: string
  description: string
  district: string
  harvestDate: Date
  totalKg: number
  pricePerKg: number
  minOrderKg: number
  deliveryCharge: number
  image: File
}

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

/**
 * Validates `multipart/form-data` fields for `POST /api/batches` before any
 * external ImageBB upload or database write runs.
 */
export function validateCreateBatchFormData(
  formData: FormData
): ValidatedBatchInput {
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

  const rawImage = formData.get("image")
  if (!(rawImage instanceof File)) {
    throw new ApiError(400, "Batch image is required")
  }
  validateImageFile(rawImage)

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
    image: rawImage,
  }
}
