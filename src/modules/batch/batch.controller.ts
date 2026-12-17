import { Readable } from "node:stream"

import { ApiError } from "../../shared/api-error.ts"
import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import { createBatch } from "./batch.service.ts"

/**
 * POST /api/batches — parses `multipart/form-data`, delegates validation,
 * ImageBB upload, and persistence to `createBatch`, and returns `201`.
 */
export const createBatchController = asyncHandler(async (req, res) => {
  if (!req.operator) {
    throw new ApiError(403, "Forbidden")
  }

  const contentType = req.headers["content-type"] ?? ""
  if (!contentType.includes("multipart/form-data")) {
    throw new ApiError(400, "Request must be multipart/form-data")
  }

  let formData: FormData
  try {
    const bodyStream = Readable.toWeb(req) as unknown as BodyInit
    formData = await new Response(bodyStream, {
      headers: req.headers as HeadersInit,
    }).formData()
  } catch {
    throw new ApiError(400, "Invalid multipart form data")
  }

  const batch = await createBatch(formData, req.operator)

  const response = new ApiResponse(
    201,
    "Harvest batch created successfully",
    batch
  )
  response.send(res)
})
