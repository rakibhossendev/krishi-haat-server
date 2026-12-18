import { ObjectId } from "mongodb"

import { ApiError } from "../../shared/api-error.ts"

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/

export type ValidatedAssistantInput = {
  message: string
}

export type ValidatedBatchDescriptionInput = {
  cropId: ObjectId
  title?: string
  district?: string
  harvestDate?: string
  totalKg?: number
  pricePerKg?: number
  language: "en" | "bn"
}

export function validateAssistantBody(rawBody: unknown): ValidatedAssistantInput {
  if (typeof rawBody !== "object" || rawBody === null || Array.isArray(rawBody)) {
    throw new ApiError(400, "Invalid request body")
  }

  const rawMessage = (rawBody as Record<string, unknown>).message
  if (typeof rawMessage !== "string") {
    throw new ApiError(400, "Message is required")
  }

  const message = rawMessage.trim()
  if (message.length < 2) {
    throw new ApiError(400, "Message must be at least 2 characters")
  }
  if (message.length > 1000) {
    throw new ApiError(400, "Message must not exceed 1000 characters")
  }

  return { message }
}

export function validateBatchDescriptionBody(
  rawBody: unknown
): ValidatedBatchDescriptionInput {
  if (typeof rawBody !== "object" || rawBody === null || Array.isArray(rawBody)) {
    throw new ApiError(400, "Invalid request body")
  }

  const body = rawBody as Record<string, unknown>

  const rawCropId = body.cropId
  if (
    typeof rawCropId !== "string" ||
    !OBJECT_ID_REGEX.test(rawCropId) ||
    !ObjectId.isValid(rawCropId)
  ) {
    throw new ApiError(400, "Please select a valid crop first")
  }

  const language = body.language === "bn" ? "bn" : "en"

  const title =
    typeof body.title === "string" && body.title.trim().length > 0
      ? body.title.trim().slice(0, 150)
      : undefined
  const district =
    typeof body.district === "string" && body.district.trim().length > 0
      ? body.district.trim().slice(0, 80)
      : undefined
  const harvestDate =
    typeof body.harvestDate === "string" && body.harvestDate.trim().length > 0
      ? body.harvestDate.trim().slice(0, 40)
      : undefined

  const totalKg =
    typeof body.totalKg === "number" && Number.isFinite(body.totalKg) && body.totalKg > 0
      ? body.totalKg
      : undefined
  const pricePerKg =
    typeof body.pricePerKg === "number" &&
    Number.isFinite(body.pricePerKg) &&
    body.pricePerKg > 0
      ? body.pricePerKg
      : undefined

  return {
    cropId: new ObjectId(rawCropId),
    title,
    district,
    harvestDate,
    totalKg,
    pricePerKg,
    language,
  }
}
