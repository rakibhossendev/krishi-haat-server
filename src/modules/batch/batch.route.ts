import { Router } from "express"

import {
  requireVerifiedOperator,
  verifyOperator,
} from "../../middlewares/verify-operator.ts"
import { verifyToken } from "../../middlewares/verify-token.ts"
import {
  createBatchController,
  deleteOperatorBatchController,
  getMyBatchesController,
  getOperatorBatchByIdController,
  getOperatorBatchOrdersController,
  updateOperatorBatchController,
  updateOperatorBatchStatusController,
} from "./batch.controller.ts"

export const batchRouter = Router()

batchRouter.post(
  "/",
  verifyToken,
  verifyOperator,
  requireVerifiedOperator,
  createBatchController
)
batchRouter.get(
  "/my-batches",
  verifyToken,
  verifyOperator,
  getMyBatchesController
)
batchRouter.get(
  "/:batchId",
  verifyToken,
  verifyOperator,
  getOperatorBatchByIdController
)
batchRouter.patch(
  "/:batchId",
  verifyToken,
  verifyOperator,
  requireVerifiedOperator,
  updateOperatorBatchController
)
batchRouter.delete(
  "/:batchId",
  verifyToken,
  verifyOperator,
  requireVerifiedOperator,
  deleteOperatorBatchController
)
batchRouter.patch(
  "/:batchId/status",
  verifyToken,
  verifyOperator,
  requireVerifiedOperator,
  updateOperatorBatchStatusController
)
batchRouter.get(
  "/:batchId/orders",
  verifyToken,
  verifyOperator,
  getOperatorBatchOrdersController
)
