import type { Filter, ObjectId } from "mongodb"
import {
  authAccounts,
  authSessions,
  batchesCollection,
  ordersCollection,
  paymentsCollection,
  users,
  type StoredUser,
} from "../../lib/db.ts"


export type UserRole = "admin" | "operator" | "user"

/** The safe user shape returned to the admin dashboard and profile view. */
export type UserSummary = {
  _id: ObjectId
  name: string
  email: string
  role: string
  image?: string | null
  phone?: string | null
  district?: string | null
  address?: string | null
  farmName?: string | null
  isVerified: boolean
  emailVerified: boolean
  createdAt: Date
  updatedAt?: Date
}

export type ProfileUpdateFields = {
  name?: string
  image?: string
  phone?: string | null
  district?: string | null
  address?: string | null
  farmName?: string | null
  updatedAt: Date
}

export type UserListParams = {
  search?: string
  role?: UserRole
  page: number
  limit: number
}

export type UserListResult = {
  users: UserSummary[]
  total: number
}

/** Whitelist projection — password, session and token fields cannot leak. */
const USER_PROJECTION = {
  _id: 1,
  name: 1,
  email: 1,
  role: 1,
  image: 1,
  phone: 1,
  district: 1,
  address: 1,
  farmName: 1,
  isVerified: 1,
  emailVerified: 1,
  createdAt: 1,
  updatedAt: 1,
} as const

/** Escapes user input so it is matched literally inside the regex. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/**
 * Count + page query against the BetterAuth `user` collection (shared with
 * the client — no separate collection). Case-insensitive substring match on
 * name or email, newest users first.
 */
export async function findUsers(
  params: UserListParams
): Promise<UserListResult> {
  const { search, role, page, limit } = params

  const filter: Filter<StoredUser> = {}

  if (role) {
    filter.role = role
  }

  if (search) {
    const pattern = escapeRegExp(search)
    filter.$or = [
      { name: { $regex: pattern, $options: "i" } },
      { email: { $regex: pattern, $options: "i" } },
    ]
  }

  const [total, found] = await Promise.all([
    users.countDocuments(filter),
    users
      .find(filter, {
        projection: USER_PROJECTION,
        sort: { createdAt: -1, _id: -1 },
        skip: (page - 1) * limit,
        limit,
      })
      .toArray(),
  ])

  return { users: found, total }
}

/** Fetches a single user by ObjectId using the safe projection. */
export async function findUserById(
  userId: ObjectId
): Promise<UserSummary | null> {
  return users.findOne<UserSummary>(
    { _id: userId },
    { projection: USER_PROJECTION }
  )
}

/** Fetches a single user by email using the safe projection. */
export async function findUserByEmail(
  email: string
): Promise<UserSummary | null> {
  return users.findOne<UserSummary>({ email }, { projection: USER_PROJECTION })
}

/** Updates only allowed profile fields for the authenticated user. */
export async function updateUserProfileByEmail(
  email: string,
  updates: ProfileUpdateFields
): Promise<UserSummary | null> {
  return users.findOneAndUpdate(
    { email },
    { $set: updates },
    {
      returnDocument: "after",
      projection: USER_PROJECTION,
    }
  )
}

/**
 * Updates an operator's `isVerified` status and `updatedAt` timestamp in the
 * BetterAuth `user` collection, matching both `_id` and `role: "operator"`.
 */
export async function updateOperatorVerification(
  userId: ObjectId,
  isVerified: boolean
): Promise<UserSummary | null> {
  return users.findOneAndUpdate(
    { _id: userId, role: "operator" },
    {
      $set: {
        isVerified,
        updatedAt: new Date(),
      },
    },
    {
      returnDocument: "after",
      projection: USER_PROJECTION,
    }
  )
}

/**
 * Checks whether any business records (`batches`, `orders`, `payments`)
 * reference the given user's email so deletion never orphans financial or
 * marketplace history.
 */
export async function hasUserBusinessReferences(
  email: string
): Promise<boolean> {
  const [batchCount, orderCount, paymentCount] = await Promise.all([
    batchesCollection.countDocuments({ operatorEmail: email }),
    ordersCollection.countDocuments({
      $or: [{ buyerEmail: email }, { operatorEmail: email }],
    }),
    paymentsCollection.countDocuments({
      $or: [{ buyerEmail: email }, { operatorEmail: email }],
    }),
  ])

  return batchCount > 0 || orderCount > 0 || paymentCount > 0
}

/**
 * Deletes a user from the BetterAuth `user` collection and cleans up their
 * BetterAuth `session` and `account` records.
 */
export async function deleteUserById(
  userId: ObjectId
): Promise<UserSummary | null> {
  const deleted = await users.findOneAndDelete(
    { _id: userId },
    { projection: USER_PROJECTION }
  )

  if (!deleted) {
    return null
  }

  const userIdStr = userId.toHexString()
  await Promise.all([
    authSessions.deleteMany({ $or: [{ userId }, { userId: userIdStr }] }),
    authAccounts.deleteMany({ $or: [{ userId }, { userId: userIdStr }] }),
  ])

  return deleted
}
