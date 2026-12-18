import { Router } from "express"

import { verifyAdmin } from "../../middlewares/verify-admin.ts"
import {
  requireVerifiedOperator,
  verifyOperator,
} from "../../middlewares/verify-operator.ts"
import { verifyToken } from "../../middlewares/verify-token.ts"
import {
  createBatchController,
  deleteOperatorBatchController,
  getAllAdminBatchesController,
  getMyBatchesController,
  getOperatorBatchByIdController,
  getOperatorBatchOrdersController,
  getPublicBatchByIdController,
  getPublicBatchesController,
  updateOperatorBatchController,
  updateOperatorBatchStatusController,
} from "./batch.controller.ts"

export const batchRouter = Router()

batchRouter.get("/", getPublicBatchesController)
batchRouter.get("/public/:batchId", getPublicBatchByIdController)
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
batchRouter.get("/admin", verifyToken, verifyAdmin, getAllAdminBatchesController)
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
