import { type StoredCrop } from "../../lib/db.ts"
import { uploadImageToImgBB } from "../../lib/imgbb.ts"
import { ApiError } from "../../shared/api-error.ts"
import {
  countBatchesUsingCrop,
  deleteCropById,
  findActiveCrops,
  findAllCropsWithUsage,
  findCropById,
  findCropByName,
  insertCrop,
  updateCropById,
  updateCropStatusById,
  type AdminCropSummary,
} from "./crop.repository.ts"
import {
  parseCropObjectId,
  parseCropStatusBody,
  validateCreateCropFormData,
  validateUpdateCropFormData,
} from "./crop.validation.ts"

/** Lists active crops for public marketplace filters and operator batch forms. */
export async function getActiveCrops(): Promise<StoredCrop[]> {
  return findActiveCrops()
}

/** Lists all crops (active + inactive) with batch usage counts for Admin. */
export async function getAllAdminCrops(): Promise<AdminCropSummary[]> {
  return findAllCropsWithUsage()
}

/** Creates a new crop with unique name validation and ImageBB upload. */
export async function createCrop(formData: FormData): Promise<AdminCropSummary> {
  const validated = validateCreateCropFormData(formData)

  const duplicate = await findCropByName(validated.name)
  if (duplicate) {
    throw new ApiError(409, `Crop "${validated.name}" already exists`)
  }

  const uploaded = await uploadImageToImgBB(validated.image)
  const now = new Date()

  const created = await insertCrop({
    name: validated.name,
    category: validated.category,
    image: uploaded.url,
    season: validated.season,
    description: validated.description,
    isActive: validated.isActive,
    createdAt: now,
    updatedAt: now,
  })

  return { ...created, batchesCount: 0 }
}

/** Updates an existing crop, checking name uniqueness and optional image replacement. */
export async function updateCrop(
  rawCropId: unknown,
  formData: FormData
): Promise<AdminCropSummary> {
  const cropId = parseCropObjectId(rawCropId)
  const existing = await findCropById(cropId)
  if (!existing) {
    throw new ApiError(404, "Crop not found")
  }

  const validated = validateUpdateCropFormData(formData)
  const duplicate = await findCropByName(validated.name, cropId)
  if (duplicate) {
    throw new ApiError(409, `Crop "${validated.name}" already exists`)
  }

  const imageUrl = validated.image
    ? (await uploadImageToImgBB(validated.image)).url
    : existing.image

  const updated = await updateCropById(cropId, {
    name: validated.name,
    category: validated.category,
    image: imageUrl,
    season: validated.season,
    description: validated.description,
    isActive: validated.isActive,
    updatedAt: new Date(),
  })

  if (!updated) {
    throw new ApiError(404, "Crop not found")
  }

  const batchesCount = await countBatchesUsingCrop(cropId)
  return { ...updated, batchesCount }
}

/** Activates or deactivates a crop. */
export async function setCropStatus(
  rawCropId: unknown,
  rawBody: unknown
): Promise<AdminCropSummary> {
  const cropId = parseCropObjectId(rawCropId)
  const isActive = parseCropStatusBody(rawBody)

  const updated = await updateCropStatusById(cropId, isActive)
  if (!updated) {
    throw new ApiError(404, "Crop not found")
  }

  const batchesCount = await countBatchesUsingCrop(cropId)
  return { ...updated, batchesCount }
}

/**
 * Deletes a crop only if no harvest batch references it; otherwise throws 409.
 */
export async function deleteCrop(rawCropId: unknown): Promise<StoredCrop> {
  const cropId = parseCropObjectId(rawCropId)
  const existing = await findCropById(cropId)
  if (!existing) {
    throw new ApiError(404, "Crop not found")
  }

  const usedCount = await countBatchesUsingCrop(cropId)
  if (usedCount > 0) {
    throw new ApiError(
      409,
      "Crop is used by a batch and cannot be deleted. Deactivate it instead."
    )
  }

  const deleted = await deleteCropById(cropId)
  if (!deleted) {
    throw new ApiError(404, "Crop not found")
  }

  return deleted
}
