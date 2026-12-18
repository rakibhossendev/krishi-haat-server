import { Router } from "express"

import { verifyToken } from "../../middlewares/verify-token.ts"
import { verifyUser } from "../../middlewares/verify-user.ts"
import {
  createPreOrderController,
  getMyOrderDetailController,
  getMyOrdersController,
} from "./order.controller.ts"

export const orderRouter = Router()

orderRouter.post("/", verifyToken, verifyUser, createPreOrderController)
orderRouter.post(
  "/pre-order",
  verifyToken,
  verifyUser,
  createPreOrderController
)
orderRouter.get("/my", verifyToken, verifyUser, getMyOrdersController)
orderRouter.get("/my/:id", verifyToken, verifyUser, getMyOrderDetailController)
