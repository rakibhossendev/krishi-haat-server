import { Router } from "express"

import { verifyAdmin } from "../../middlewares/verify-admin.ts"
import { verifyToken } from "../../middlewares/verify-token.ts"
import { verifyUser } from "../../middlewares/verify-user.ts"
import {
  createCheckoutSessionController,
  getAdminPaymentsController,
  getMyPaymentsController,
  stripeWebhookController,
} from "./payment.controller.ts"

export const paymentRouter = Router()

// Stripe Webhook (raw body + Stripe-Signature verified; no Bearer token)
paymentRouter.post("/webhook", stripeWebhookController)

// Buyer & Admin authenticated endpoints
paymentRouter.post(
  "/checkout",
  verifyToken,
  verifyUser,
  createCheckoutSessionController
)
paymentRouter.get("/my", verifyToken, verifyUser, getMyPaymentsController)
paymentRouter.get("/admin", verifyToken, verifyAdmin, getAdminPaymentsController)
