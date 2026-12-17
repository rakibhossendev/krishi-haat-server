import { Router } from "express"

import { verifyAdmin } from "../../middlewares/verify-admin.ts"
import { verifyToken } from "../../middlewares/verify-token.ts"
import {
  createCropController,
  deleteCropController,
  getActiveCropsController,
  getAllAdminCropsController,
  updateCropController,
  updateCropStatusController,
} from "./crop.controller.ts"

export const cropRouter = Router()

cropRouter.get("/", getActiveCropsController)
cropRouter.get("/all", verifyToken, verifyAdmin, getAllAdminCropsController)
cropRouter.post("/", verifyToken, verifyAdmin, createCropController)
cropRouter.patch("/:cropId", verifyToken, verifyAdmin, updateCropController)
cropRouter.patch(
  "/:cropId/status",
  verifyToken,
  verifyAdmin,
  updateCropStatusController
)
cropRouter.delete("/:cropId", verifyToken, verifyAdmin, deleteCropController)
