
import express, { type Express, type Request, type Response } from "express"

import { corsMiddleware } from "./middlewares/cors.ts"
import { errorHandler } from "./middlewares/error-handler.ts"
import { notFoundHandler } from "./middlewares/not-found.ts"
import { aiRouter } from "./modules/ai/ai.route.ts"
import { batchRouter } from "./modules/batch/batch.route.ts"
import { cropRouter } from "./modules/crop/crop.route.ts"
import { dashboardRouter } from "./modules/dashboard/dashboard.route.ts"
import { orderRouter } from "./modules/order/order.route.ts"
import { paymentRouter } from "./modules/payment/payment.route.ts"
import { userRouter } from "./modules/user/user.route.ts"

const app: Express = express()

// Middlewares
app.use(corsMiddleware)
// Stripe webhook requires the raw request body for signature verification
app.use(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "1mb" })
)
app.use(
  "/api/payment/webhook",
  express.raw({ type: "application/json", limit: "1mb" })
)
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Health Check
app.get("/", (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "KrishiHaat API is running",
  })
})

// Routes
app.use("/api/users", userRouter)
app.use("/api/crops", cropRouter)
app.use("/api/batches", batchRouter)
app.use("/api/orders", orderRouter)
app.use("/api/dashboard", dashboardRouter)
app.use("/api/payments", paymentRouter)
app.use("/api/payment", paymentRouter)
app.use("/api/ai", aiRouter)

// 404 + centralized error handler (must be registered after every route)
app.use(notFoundHandler)
app.use(errorHandler)

export default app
