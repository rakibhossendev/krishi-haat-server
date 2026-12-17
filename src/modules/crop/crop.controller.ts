import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import { parseMultipartFormData } from "../../shared/multipart.ts"
import {
  createCrop,
  deleteCrop,
  getActiveCrops,
  getAllAdminCrops,
  setCropStatus,
  updateCrop,
} from "./crop.service.ts"

/** GET /api/crops — public list of active crops sorted by name. */
export const getActiveCropsController = asyncHandler(async (_req, res) => {
  const crops = await getActiveCrops()
  const response = new ApiResponse(200, "Crops retrieved successfully", crops)
  response.send(res)
})

/** GET /api/crops/all — Admin list of all crops (active + inactive). */
export const getAllAdminCropsController = asyncHandler(async (_req, res) => {
  const crops = await getAllAdminCrops()
  const response = new ApiResponse(200, "All crops retrieved successfully", crops)
  response.send(res)
})

/** POST /api/crops — Admin creates a new crop with ImageBB upload. */
export const createCropController = asyncHandler(async (req, res) => {
  const formData = await parseMultipartFormData(req)
  const crop = await createCrop(formData)
  const response = new ApiResponse(201, "Crop created successfully", crop)
  response.send(res)
})

/** PATCH /api/crops/:cropId — Admin updates an existing crop. */
export const updateCropController = asyncHandler(async (req, res) => {
  const formData = await parseMultipartFormData(req)
  const crop = await updateCrop(req.params.cropId, formData)
  const response = new ApiResponse(200, "Crop updated successfully", crop)
  response.send(res)
})

/** PATCH /api/crops/:cropId/status — Admin activates/deactivates a crop. */
export const updateCropStatusController = asyncHandler(async (req, res) => {
  const crop = await setCropStatus(req.params.cropId, req.body)
  const response = new ApiResponse(
    200,
    crop.isActive ? "Crop activated successfully" : "Crop deactivated successfully",
    crop
  )
  response.send(res)
})

/** DELETE /api/crops/:cropId — Admin deletes an unused crop. */
export const deleteCropController = asyncHandler(async (req, res) => {
  const crop = await deleteCrop(req.params.cropId)
  const response = new ApiResponse(200, "Crop deleted successfully", crop)
  response.send(res)
})
