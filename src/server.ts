
import app from "./app.ts"
import { env } from "./config/env.config.ts"
import { connectDB } from "./lib/db.ts"

const startServer = async (): Promise<void> => {
  try {
    await connectDB()

    app.listen(env.PORT, () => {
      console.log(`Server running on port ${env.PORT}`)
    })
  } catch (error: unknown) {
    console.error("Failed to start server:", error)
    process.exit(1)
  }
}

startServer()
