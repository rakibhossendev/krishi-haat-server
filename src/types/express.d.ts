import "express-serve-static-core"
import type { ObjectId } from "mongodb"

export type AuthenticatedOperator = {
  _id: ObjectId
  name: string
  email: string
  farmName: string
  isVerified: boolean
}

declare module "express-serve-static-core" {
  interface Request {
    /** Set by verifyToken from the verified JWT — identity only, never role. */
    user?: { email: string }
    /** Set by verifyOperator from the DB user record. */
    operator?: AuthenticatedOperator
  }
}
