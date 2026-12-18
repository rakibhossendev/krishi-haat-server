import { type BatchStatus, type StoredBatch } from "../../lib/db.ts"
import { uploadImageToImgBB } from "../../lib/imgbb.ts"
import { ApiError } from "../../shared/api-error.ts"
import type { AuthenticatedOperator } from "../../types/express.d.ts"
import { findActiveCropById } from "../crop/crop.repository.ts"
import {
  countConfirmedOrdersForBatch,
  deleteOpenBatch,
  findBatchById,
  findBatchesWithStats,
  findBatchOrders,
  findPublicBatchById,
  findPublicBatches,
  insertBatch,
  transitionBatchStatusWithOrders,
  updateOpenBatch,
} from "./batch.repository.ts"
import type {
  BatchOrderListResult,
  BatchStatusUpdateResult,
  OperatorBatchListResult,
  OperatorBatchSummary,
  PublicBatchDetail,
  PublicBatchListResult,
} from "./batch.types.ts"
import {
  parseBatchObjectId,
  parseBatchStatusFilter,
  parseBatchStatusTarget,
  parsePaginationQuery,
  parsePublicBatchQuery,
  validateCreateBatchFormData,
  validateUpdateBatchFormData,
  type TargetBatchStatus,
} from "./batch.validation.ts"

const ALLOWED_STATUS_TRANSITIONS: Record<
  BatchStatus,
  readonly TargetBatchStatus[]
> = {
  open: ["dispatched", "cancelled"],
  dispatched: ["delivered"],
  delivered: [],
  cancelled: [],
}

async function getOwnedBatchOrThrow(
  rawBatchId: unknown,
  operatorEmail: string
): Promise<StoredBatch> {
  const batchId = parseBatchObjectId(rawBatchId)
  const batch = await findBatchById(batchId)

  if (!batch) {
    throw new ApiError(404, "Harvest batch not found")
  }

  if (batch.operatorEmail !== operatorEmail) {
    throw new ApiError(403, "You do not have permission to access this batch")
  }

  return batch
}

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

/** Lists paginated batches belonging to the authenticated operator. */
export async function getOperatorBatches(
  query: Record<string, unknown>,
  operatorEmail: string
): Promise<OperatorBatchListResult> {
  const { page, limit } = parsePaginationQuery(query)
  const status = parseBatchStatusFilter(query.status)

  const { batches, total } = await findBatchesWithStats({
    operatorEmail,
    status,
    page,
    limit,
  })

  return {
    batches,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  }
}

/** Lists all batches across the platform for Admin (read-only + status/search filters). */
export async function getAllAdminBatches(
  query: Record<string, unknown>
): Promise<OperatorBatchListResult> {
  const { page, limit } = parsePaginationQuery(query)
  const status = parseBatchStatusFilter(query.status)
  const search =
    typeof query.search === "string" && query.search.trim().length > 0
      ? query.search.trim()
      : undefined

  const { batches, total } = await findBatchesWithStats({
    status,
    search,
    page,
    limit,
  })

  return {
    batches,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  }
}

/** Fetches a single batch owned by the authenticated operator with sold/delete info. */
export async function getOperatorBatchById(
  rawBatchId: unknown,
  operatorEmail: string
): Promise<OperatorBatchSummary> {
  const batch = await getOwnedBatchOrThrow(rawBatchId, operatorEmail)
  const confirmedOrdersCount = await countConfirmedOrdersForBatch(batch._id)
  const soldKg = Math.max(0, batch.totalKg - batch.availableKg)

  return {
    ...batch,
    soldKg,
    confirmedOrdersCount,
    canDelete: batch.status === "open" && confirmedOrdersCount === 0,
  }
}

/**
 * Updates an `open` batch owned by the operator. Preserves `soldKg` when
 * recalculating `availableKg = newTotalKg - soldKg`, and rejects reducing
 * `totalKg` below `soldKg`.
 */
export async function updateOperatorBatch(
  rawBatchId: unknown,
  formData: FormData,
  operator: AuthenticatedOperator
): Promise<OperatorBatchSummary> {
  const existing = await getOwnedBatchOrThrow(rawBatchId, operator.email)

  if (existing.status !== "open") {
    throw new ApiError(409, "Only open batches can be edited")
  }

  const validated = validateUpdateBatchFormData(formData)
  const soldKg = Math.max(0, existing.totalKg - existing.availableKg)

  if (validated.totalKg < soldKg) {
    throw new ApiError(
      400,
      `Total kg cannot be less than the quantity already sold (${soldKg} kg)`
    )
  }

  const crop = await findActiveCropById(validated.cropId)
  if (!crop) {
    throw new ApiError(400, "Selected crop does not exist or is inactive")
  }

  const imageUrl = validated.image
    ? (await uploadImageToImgBB(validated.image)).url
    : existing.image

  const availableKg = validated.totalKg - soldKg

  const updated = await updateOpenBatch(existing._id, operator.email, {
    cropId: crop._id,
    cropName: crop.name,
    category: crop.category,
    title: validated.title,
    description: validated.description,
    image: imageUrl,
    district: validated.district,
    harvestDate: validated.harvestDate,
    totalKg: validated.totalKg,
    availableKg,
    pricePerKg: validated.pricePerKg,
    minOrderKg: validated.minOrderKg,
    deliveryCharge: validated.deliveryCharge,
    updatedAt: new Date(),
  })

  if (!updated) {
    throw new ApiError(409, "Batch could not be updated because it is no longer open")
  }

  const confirmedOrdersCount = await countConfirmedOrdersForBatch(updated._id)

  return {
    ...updated,
    soldKg,
    confirmedOrdersCount,
    canDelete: updated.status === "open" && confirmedOrdersCount === 0,
  }
}

/**
 * Deletes an `open` batch owned by the operator only when no `confirmed`
 * orders exist in the `orders` collection.
 */
export async function deleteOperatorBatch(
  rawBatchId: unknown,
  operatorEmail: string
): Promise<StoredBatch> {
  const existing = await getOwnedBatchOrThrow(rawBatchId, operatorEmail)

  if (existing.status !== "open") {
    throw new ApiError(
      409,
      `Cannot delete a batch with status "${existing.status}"`
    )
  }

  const confirmedCount = await countConfirmedOrdersForBatch(existing._id)
  if (confirmedCount > 0) {
    throw new ApiError(
      409,
      `Cannot delete batch because it has ${confirmedCount} confirmed order(s)`
    )
  }

  const deleted = await deleteOpenBatch(existing._id, operatorEmail)
  if (!deleted) {
    throw new ApiError(409, "Batch could not be deleted")
  }

  return deleted
}

/**
 * Enforces the Batch Status Rules state machine (`open -> dispatched | cancelled`,
 * `dispatched -> delivered`; `delivered` and `cancelled` are final) and
 * cascades matching order status/payment updates inside a transaction.
 */
export async function updateOperatorBatchStatus(
  rawBatchId: unknown,
  rawBody: unknown,
  operatorEmail: string
): Promise<BatchStatusUpdateResult> {
  const existing = await getOwnedBatchOrThrow(rawBatchId, operatorEmail)
  const targetStatus = parseBatchStatusTarget(rawBody)

  const allowedTargets = ALLOWED_STATUS_TRANSITIONS[existing.status]
  if (!allowedTargets.includes(targetStatus)) {
    throw new ApiError(
      409,
      `Cannot change batch status from "${existing.status}" to "${targetStatus}"`
    )
  }

  const result = await transitionBatchStatusWithOrders(
    existing._id,
    operatorEmail,
    existing.status,
    targetStatus
  )

  if (!result) {
    throw new ApiError(409, "Batch status changed concurrently; please refresh")
  }

  return result
}

/** Public marketplace listing: search, category, district, sort, and 9/page pagination. */
export async function getPublicBatches(
  query: Record<string, unknown>
): Promise<PublicBatchListResult> {
  const params = parsePublicBatchQuery(query)
  const { batches, total } = await findPublicBatches(params)

  return {
    batches,
    total,
    page: params.page,
    totalPages: Math.ceil(total / params.limit),
  }
}

/** Public batch details by ID — returns 404 for invalid or missing IDs. */
export async function getPublicBatchById(
  rawBatchId: unknown
): Promise<PublicBatchDetail> {
  let batchId
  try {
    batchId = parseBatchObjectId(rawBatchId)
  } catch {
    throw new ApiError(404, "Harvest batch not found")
  }

  const batch = await findPublicBatchById(batchId)
  if (!batch) {
    throw new ApiError(404, "Harvest batch not found")
  }

  return batch
}

/** Lists paginated orders for a batch owned by the authenticated operator. */
export async function getOperatorBatchOrders(
  rawBatchId: unknown,
  query: Record<string, unknown>,
  operatorEmail: string
): Promise<BatchOrderListResult> {
  const batch = await getOwnedBatchOrThrow(rawBatchId, operatorEmail)
  const { page, limit } = parsePaginationQuery(query)

  const { orders, total } = await findBatchOrders(batch._id, page, limit)

  return {
    orders,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    },
  }
}
