import { MongoClient } from "mongodb"
import { env } from "../config/env.config.ts"

export const DB_NAME = "krishihat"
export const client = new MongoClient(env.MONGODB_BASE_URL)

let database = client.db(DB_NAME)

export async function connectDB() {
  try {
    await client.connect()
    database = client.db(DB_NAME)
    console.log("MongoDB connected successfully")
    return database
  } catch (error) {
    console.error("MongoDB connection failed:", error)
    throw error
  }
}

// Collections
export const users = database.collection("user")
