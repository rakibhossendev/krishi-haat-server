import { ApiError } from "../../shared/api-error.ts"
import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import {
  askHarvestAssistant,
  generateBatchDescription,
} from "./ai.service.ts"

/** POST /api/ai/assistant — authenticated Harvest & Marketplace Assistant. */
export const askHarvestAssistantController = asyncHandler(async (req, res) => {
  if (!req.user?.email) {
    throw new ApiError(401, "Unauthorized")
  }

  const result = await askHarvestAssistant(req.body, req.user.email)
  new ApiResponse(200, "AI response generated successfully", result).send(res)
})

/** POST /api/ai/batch-description — verified operator batch description generator. */
export const generateBatchDescriptionController = asyncHandler(
  async (req, res) => {
    if (!req.operator) {
      throw new ApiError(403, "Forbidden")
    }

    const result = await generateBatchDescription(
      req.body,
      req.operator.email,
      req.operator.farmName
    )
    new ApiResponse(
      200,
      "Batch description generated successfully",
      result
    ).send(res)
  }
)
