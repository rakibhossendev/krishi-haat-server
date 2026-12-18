import { Router } from "express"

import {
  requireVerifiedOperator,
  verifyOperator,
} from "../../middlewares/verify-operator.ts"
import { verifyToken } from "../../middlewares/verify-token.ts"
import {
  askHarvestAssistantController,
  generateBatchDescriptionController,
} from "./ai.controller.ts"

export const aiRouter = Router()

aiRouter.post("/assistant", verifyToken, askHarvestAssistantController)
aiRouter.post(
  "/batch-description",
  verifyToken,
  verifyOperator,
  requireVerifiedOperator,
  generateBatchDescriptionController
)
