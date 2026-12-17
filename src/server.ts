
import app from "./app.ts"
import { connectDB } from "./lib/db.ts"

// Render injects PORT; locally it defaults to 4000 so the Next.js dev server
// can keep 3000 (BETTER_AUTH_URL).
const PORT = Number(process.env.PORT ?? 4000)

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
