import { MongoClient, type ObjectId } from "mongodb"
import { env } from "../config/env.config.ts"

export const DB_NAME = "krishihaat"
export const client = new MongoClient(env.MONGODB_BASE_URL)

/** BetterAuth's `user` document — typed so every query stays type-safe. */
export type StoredUser = {
  _id: ObjectId
  name: string
  email: string
  emailVerified: boolean
  createdAt: Date
  updatedAt: Date
  role: string
  phone?: string | null
  district?: string | null
  isVerified: boolean
}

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
export const users = database.collection<StoredUser>("user")
export const authSessions = database.collection("session")
export const authAccounts = database.collection("account")
export const batchesCollection = database.collection("batches")
export const ordersCollection = database.collection("orders")
export const paymentsCollection = database.collection("payments")
