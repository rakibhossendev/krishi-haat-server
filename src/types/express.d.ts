import "express-serve-static-core"

declare module "express-serve-static-core" {
  interface Request {
    /** Set by verifyToken from the verified JWT — identity only, never role. */
    user?: { email: string }
  }
}
