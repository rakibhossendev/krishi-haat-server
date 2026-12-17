
import express, { type Express, type Request, type Response } from "express"

const app: Express = express()

// Middlewares
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Health Check
app.get("/", (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "KrishiHaat API is running",
  })
})

export default app
