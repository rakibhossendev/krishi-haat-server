import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import { getActiveCrops } from "./crop.service.ts"

/** GET /api/crops — returns all active crops sorted by name. */
export const getActiveCropsController = asyncHandler(async (_req, res) => {
  const crops = await getActiveCrops()

  const response = new ApiResponse(200, "Crops retrieved successfully", crops)
  response.send(res)
})
