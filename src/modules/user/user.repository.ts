import type { Filter, ObjectId } from "mongodb"

import { users, type StoredUser } from "../../lib/db.ts"

export type UserRole = "admin" | "operator" | "user"

/** The safe user shape returned to the admin dashboard. */
export type UserSummary = {
  _id: ObjectId
  name: string
  email: string
  role: string
  phone?: string | null
  district?: string | null
  isVerified: boolean
  emailVerified: boolean
  createdAt: Date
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
  phone: 1,
  district: 1,
  isVerified: 1,
  emailVerified: 1,
  createdAt: 1,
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
