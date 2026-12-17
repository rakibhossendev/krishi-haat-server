import { Router } from "express"

import {
  requireVerifiedOperator,
  verifyOperator,
} from "../../middlewares/verify-operator.ts"
import { verifyToken } from "../../middlewares/verify-token.ts"
import { createBatchController } from "./batch.controller.ts"

export const batchRouter = Router()

batchRouter.post(
  "/",
  verifyToken,
  verifyOperator,
  requireVerifiedOperator,
  createBatchController
)
