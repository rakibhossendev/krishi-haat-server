import mongoose from "mongoose"

import { env } from "../config/env.config.ts"

// Reuse one connection across dev hot reloads so module re-evaluation does
// not open a new connection every time.
const globalWithMongoose = globalThis as typeof globalThis & {
  mongooseConnection?: typeof mongoose
}

/** Connect to MongoDB once and reuse the shared connection. */
export async function connectDB(): Promise<typeof mongoose> {
  if (globalWithMongoose.mongooseConnection) {
    return globalWithMongoose.mongooseConnection
  }

  const connection = await mongoose.connect(env.MONGODB_BASE_URL)
  globalWithMongoose.mongooseConnection = connection
  return connection
}
