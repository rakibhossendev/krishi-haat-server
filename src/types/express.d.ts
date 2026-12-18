import "express-serve-static-core"
import type { ObjectId } from "mongodb"

export type AuthenticatedOperator = {
  _id: ObjectId
  name: string
  email: string
  farmName: string
  isVerified: boolean
}

export type AuthenticatedBuyer = {
  _id: ObjectId
  name: string
  email: string
  phone?: string | null
  district?: string | null
  address?: string | null
}

declare module "express-serve-static-core" {
  interface Request {
    /** Set by verifyToken from the verified JWT — identity only, never role. */
    user?: { email: string }
    /** Set by verifyOperator from the DB user record. */
    operator?: AuthenticatedOperator
    /** Set by verifyUser from the DB user record. */
    buyer?: AuthenticatedBuyer
  }
}
