import { ObjectId } from "mongodb"

import type { CropCategory } from "../../lib/db.ts"
import { validateImageFile } from "../../lib/imgbb.ts"
import { ApiError } from "../../shared/api-error.ts"

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/

const VALID_CATEGORIES = new Set<CropCategory>([
  "Fruit",
  "Vegetable",
  "Rice & Grain",
  "Fish",
  "Honey & Dairy",
  "Spice",
])

export type ValidatedCropFields = {
  name: string
  category: CropCategory
  season: string
  description: string
  isActive: boolean
}

export type ValidatedCropCreateInput = ValidatedCropFields & {
  image: File
}

export type ValidatedCropUpdateInput = ValidatedCropFields & {
  image?: File
}

function readRequiredText(
  formData: FormData,
  field: string,
  label: string,
  minLength: number,
  maxLength: number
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

function validateCropFields(formData: FormData): ValidatedCropFields {
  const name = readRequiredText(formData, "name", "Crop name", 2, 100)
  const rawCategory = readRequiredText(formData, "category", "Category", 1, 50)
  if (!VALID_CATEGORIES.has(rawCategory as CropCategory)) {
    throw new ApiError(400, "Invalid crop category")
  }

  const season = readRequiredText(formData, "season", "Season", 2, 100)
  const description = readRequiredText(
    formData,
    "description",
    "Description",
    5,
    1000
  )

  const rawIsActive = formData.get("isActive")
  let isActive = true
  if (rawIsActive !== null) {
    if (rawIsActive === "true") isActive = true
    else if (rawIsActive === "false") isActive = false
    else throw new ApiError(400, "isActive must be true or false")
  }

  return {
    name,
    category: rawCategory as CropCategory,
    season,
    description,
    isActive,
  }
}

export function validateCreateCropFormData(
  formData: FormData
): ValidatedCropCreateInput {
  const fields = validateCropFields(formData)
  const rawImage = formData.get("image")
  if (!(rawImage instanceof File)) {
    throw new ApiError(400, "Crop image is required")
  }
  validateImageFile(rawImage)

  return { ...fields, image: rawImage }
}

export function validateUpdateCropFormData(
  formData: FormData
): ValidatedCropUpdateInput {
  const fields = validateCropFields(formData)
  const rawImage = formData.get("image")

  if (rawImage instanceof File && rawImage.size > 0) {
    validateImageFile(rawImage)
    return { ...fields, image: rawImage }
  }

  if (rawImage !== null && !(rawImage instanceof File)) {
    throw new ApiError(400, "Invalid crop image upload")
  }

  return fields
}

export function parseCropObjectId(rawCropId: unknown): ObjectId {
  if (
    typeof rawCropId !== "string" ||
    !OBJECT_ID_REGEX.test(rawCropId) ||
    !ObjectId.isValid(rawCropId)
  ) {
    throw new ApiError(400, "Invalid crop ID")
  }
  return new ObjectId(rawCropId)
}

export function parseCropStatusBody(rawBody: unknown): boolean {
  if (
    typeof rawBody !== "object" ||
    rawBody === null ||
    Array.isArray(rawBody) ||
    !("isActive" in rawBody) ||
    typeof (rawBody as { isActive: unknown }).isActive !== "boolean"
  ) {
    throw new ApiError(400, "isActive must be a boolean")
  }
  return (rawBody as { isActive: boolean }).isActive
}

