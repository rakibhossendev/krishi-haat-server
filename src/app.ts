
import express, { type Express, type Request, type Response } from "express"

import { corsMiddleware } from "./middlewares/cors.ts"
import { errorHandler } from "./middlewares/error-handler.ts"
import { notFoundHandler } from "./middlewares/not-found.ts"
import { userRouter } from "./modules/user/user.route.ts"

const app: Express = express()

// Middlewares
app.use(corsMiddleware)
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

// 404 + centralized error handler (must be registered after every route)
app.use(notFoundHandler)
app.use(errorHandler)

export default app
