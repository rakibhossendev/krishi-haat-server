import { Router } from "express"

import { verifyAdmin } from "../../middlewares/verify-admin.ts"
import { verifyToken } from "../../middlewares/verify-token.ts"
import { verifyUser } from "../../middlewares/verify-user.ts"
import {
  getAdminPaymentsController,
  getMyPaymentsController,
  paymentCancelCallbackController,
  paymentFailCallbackController,
  paymentIpnController,
  paymentSuccessCallbackController,
} from "./payment.controller.ts"

export const paymentRouter = Router()

// SSLCommerz gateway callbacks & IPN (unauthenticated by design; verified via Validation API)
paymentRouter.all("/success", paymentSuccessCallbackController)
paymentRouter.all("/fail", paymentFailCallbackController)
paymentRouter.all("/cancel", paymentCancelCallbackController)
paymentRouter.post("/ipn", paymentIpnController)

// Buyer & Admin authenticated endpoints
paymentRouter.get("/my", verifyToken, verifyUser, getMyPaymentsController)
paymentRouter.get("/admin", verifyToken, verifyAdmin, getAdminPaymentsController)
