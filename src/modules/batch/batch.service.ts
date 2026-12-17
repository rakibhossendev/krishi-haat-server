import { type StoredBatch } from "../../lib/db.ts"
import { uploadImageToImgBB } from "../../lib/imgbb.ts"
import { ApiError } from "../../shared/api-error.ts"
import type { AuthenticatedOperator } from "../../types/express.d.ts"
import { findActiveCropById } from "../crop/crop.repository.ts"
import { insertBatch } from "./batch.repository.ts"
import { validateCreateBatchFormData } from "./batch.validation.ts"

/**
 * Validates batch input, confirms the selected crop is active, uploads the
 * batch image to ImageBB, and persists the new batch with operator identity
 * derived exclusively from the verified DB user record.
 */
export async function createBatch(
  formData: FormData,
  operator: AuthenticatedOperator
): Promise<StoredBatch> {
  if (!operator.farmName.trim()) {
    throw new ApiError(
      400,
      "Farm or group name is required on your operator profile before creating a batch"
    )
  }

  const validated = validateCreateBatchFormData(formData)

  const crop = await findActiveCropById(validated.cropId)
  if (!crop) {
    throw new ApiError(400, "Selected crop does not exist or is inactive")
  }

  const uploaded = await uploadImageToImgBB(validated.image)
  const now = new Date()

  try {
    return await insertBatch({
      cropId: crop._id,
      cropName: crop.name,
      category: crop.category,
      title: validated.title,
      description: validated.description,
      image: uploaded.url,
      district: validated.district,
      harvestDate: validated.harvestDate,
      totalKg: validated.totalKg,
      availableKg: validated.totalKg,
      pricePerKg: validated.pricePerKg,
      minOrderKg: validated.minOrderKg,
      deliveryCharge: validated.deliveryCharge,
      status: "open",
      operatorId: operator._id,
      operatorName: operator.name,
      operatorEmail: operator.email,
      farmName: operator.farmName,
      createdAt: now,
      updatedAt: now,
    })
  } catch (error) {
    console.error(
      "[batch] DB insert failed after ImageBB upload; ImageBB v1 does not provide a REST delete endpoint for automated cleanup.",
      { deleteUrl: uploaded.deleteUrl }
    )
    throw error
  }
}
