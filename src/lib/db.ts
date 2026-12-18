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
  image?: string | null
  phone?: string | null
  district?: string | null
  address?: string | null
  farmName?: string | null
  isVerified: boolean
}

export type CropCategory =
  | "Fruit"
  | "Vegetable"
  | "Rice & Grain"
  | "Fish"
  | "Honey & Dairy"
  | "Spice"

export type StoredCrop = {
  _id: ObjectId
  name: string
  category: CropCategory
  image: string
  season: string
  description: string
  isActive: boolean
  createdAt: Date
  updatedAt?: Date
}

export type BatchStatus = "open" | "dispatched" | "delivered" | "cancelled"

export type StoredBatch = {
  _id: ObjectId
  cropId: ObjectId
  cropName: string
  category: CropCategory
  title: string
  description: string
  image: string
  district: string
  harvestDate: Date
  totalKg: number
  availableKg: number
  pricePerKg: number
  minOrderKg: number
  deliveryCharge: number
  status: BatchStatus
  operatorId: ObjectId
  operatorName: string
  operatorEmail: string
  farmName: string
  createdAt: Date
  updatedAt: Date
}

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "dispatched"
  | "delivered"
  | "failed"
  | "cancelled"

export type PaymentStatus = "unpaid" | "paid" | "refund_pending"

export type StoredOrder = {
  _id: ObjectId
  batchId: ObjectId
  batchTitle: string
  cropName: string
  image: string
  harvestDate: Date
  operatorEmail: string
  farmName: string
  buyerName: string
  buyerEmail: string
  buyerPhone?: string
  deliveryAddress?: string
  deliveryDistrict?: string
  quantityKg: number
  pricePerKg: number
  subtotal?: number
  deliveryCharge: number
  totalAmount: number
  status: OrderStatus
  paymentStatus: PaymentStatus
  tranId: string
  idempotencyKey?: string
  stripeSessionId?: string
  stripePaymentIntentId?: string
  processedStripeEventIds?: string[]
  createdAt: Date
  updatedAt?: Date
}

export type PaymentRecordStatus = "VALID" | "FAILED" | "CANCELLED"

export type StoredPayment = {
  _id: ObjectId
  orderId: ObjectId
  batchId: ObjectId
  tranId: string
  valId?: string
  stripeSessionId?: string
  stripePaymentIntentId?: string
  stripeEventId?: string
  amount: number
  currency: string
  status: PaymentRecordStatus
  cardType: string
  buyerEmail: string
  operatorEmail: string
  cropName: string
  createdAt: Date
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
export const cropsCollection = database.collection<StoredCrop>("crops")
export const batchesCollection = database.collection<StoredBatch>("batches")
export const ordersCollection = database.collection<StoredOrder>("orders")
export const paymentsCollection = database.collection<StoredPayment>("payments")
