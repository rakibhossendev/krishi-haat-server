
import app from "./app.ts"
import { connectDB } from "./lib/db.ts"

const PORT = 3000

const startServer = async (): Promise<void> => {
  try {
    await connectDB()

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`)
    })
  } catch (error: unknown) {
    console.error("Failed to start server:", error)
    process.exit(1)
  }
}

startServer()
