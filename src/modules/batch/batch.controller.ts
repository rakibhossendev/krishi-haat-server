import { ApiError } from "../../shared/api-error.ts"
import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import { parseMultipartFormData } from "../../shared/multipart.ts"
import {
  createBatch,
  deleteOperatorBatch,
  getAllAdminBatches,
  getOperatorBatchById,
  getOperatorBatches,
  getOperatorBatchOrders,
  getPublicBatchById,
  getPublicBatches,
  updateOperatorBatch,
  updateOperatorBatchStatus,
} from "./batch.service.ts"

/** GET /api/batches — public marketplace listing with search, filter, sort, pagination. */
export const getPublicBatchesController = asyncHandler(async (req, res) => {
  const result = await getPublicBatches(req.query)

  const response = new ApiResponse(
    200,
    "Harvest batches retrieved successfully",
    result
  )
  response.send(res)
})

/** GET /api/batches/public/:batchId — public batch details + operator summary. */
export const getPublicBatchByIdController = asyncHandler(async (req, res) => {
  const batch = await getPublicBatchById(req.params.batchId)

  const response = new ApiResponse(
    200,
    "Harvest batch retrieved successfully",
    batch
  )
  response.send(res)
})

/** POST /api/batches — creates a new harvest batch for the verified operator. */
export const createBatchController = asyncHandler(async (req, res) => {
  if (!req.operator) {
    throw new ApiError(403, "Forbidden")
  }

  const formData = await parseMultipartFormData(req)
  const batch = await createBatch(formData, req.operator)

  const response = new ApiResponse(
    201,
    "Harvest batch created successfully",
    batch
  )
  response.send(res)
})

/** GET /api/batches/my-batches — lists paginated batches for the authenticated operator. */
export const getMyBatchesController = asyncHandler(async (req, res) => {
  if (!req.operator) {
    throw new ApiError(403, "Forbidden")
  }

  const result = await getOperatorBatches(req.query, req.operator.email)

  const response = new ApiResponse(
    200,
    "Operator batches retrieved successfully",
    result.batches,
    result.pagination
  )
  response.send(res)
})

/** GET /api/batches/admin — lists all batches for Admin with status/search filters. */
export const getAllAdminBatchesController = asyncHandler(async (req, res) => {
  const result = await getAllAdminBatches(req.query)

  const response = new ApiResponse(
    200,
    "All batches retrieved successfully",
    result.batches,
    result.pagination
  )
  response.send(res)
})

/** GET /api/batches/:batchId — returns one owned batch with sold/delete metadata. */
export const getOperatorBatchByIdController = asyncHandler(async (req, res) => {
  if (!req.operator) {
    throw new ApiError(403, "Forbidden")
  }

  const batch = await getOperatorBatchById(
    req.params.batchId,
    req.operator.email
  )

  const response = new ApiResponse(
    200,
    "Harvest batch retrieved successfully",
    batch
  )
  response.send(res)
})

/** PATCH /api/batches/:batchId — edits an open batch owned by the verified operator. */
export const updateOperatorBatchController = asyncHandler(async (req, res) => {
  if (!req.operator) {
    throw new ApiError(403, "Forbidden")
  }

  const formData = await parseMultipartFormData(req)
  const updated = await updateOperatorBatch(
    req.params.batchId,
    formData,
    req.operator
  )

  const response = new ApiResponse(
    200,
    "Harvest batch updated successfully",
    updated
  )
  response.send(res)
})

/** DELETE /api/batches/:batchId — deletes an open batch without confirmed orders. */
export const deleteOperatorBatchController = asyncHandler(async (req, res) => {
  if (!req.operator) {
    throw new ApiError(403, "Forbidden")
  }

  const deleted = await deleteOperatorBatch(
    req.params.batchId,
    req.operator.email
  )

  const response = new ApiResponse(
    200,
    "Harvest batch deleted successfully",
    deleted
  )
  response.send(res)
})

/** PATCH /api/batches/:batchId/status — transitions batch status & cascades orders. */
export const updateOperatorBatchStatusController = asyncHandler(
  async (req, res) => {
    if (!req.operator) {
      throw new ApiError(403, "Forbidden")
    }

    const result = await updateOperatorBatchStatus(
      req.params.batchId,
      req.body,
      req.operator.email
    )

    const response = new ApiResponse(
      200,
      `Batch marked as ${result.batch.status}`,
      result
    )
    response.send(res)
  }
)

/** GET /api/batches/:batchId/orders — lists paginated orders for an owned batch. */
export const getOperatorBatchOrdersController = asyncHandler(
  async (req, res) => {
    if (!req.operator) {
      throw new ApiError(403, "Forbidden")
    }

    const result = await getOperatorBatchOrders(
      req.params.batchId,
      req.query,
      req.operator.email
    )

    const response = new ApiResponse(
      200,
      "Batch orders retrieved successfully",
      result.orders,
      result.pagination
    )
    response.send(res)
  }
)
