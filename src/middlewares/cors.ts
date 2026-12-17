import type { RequestHandler } from "express"

import { env } from "../config/env.config.ts"

const ALLOWED_ORIGINS = new Set<string>([
  new URL(env.CLIENT_SIDE_BASE_URL).origin,
  ...(process.env.NODE_ENV !== "production"
    ? ["http://localhost:3000", "http://127.0.0.1:3000"]
    : []),
])

/**
 * Explicit origin-allowlist CORS middleware so BetterAuth-authenticated
 * browser requests from the Next.js client succeed with credentials.
 */
export const corsMiddleware: RequestHandler = (req, res, next) => {
  const origin = req.headers.origin

  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin)
    res.setHeader("Vary", "Origin")
    res.setHeader("Access-Control-Allow-Credentials", "true")
    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET, POST, PUT, PATCH, DELETE, OPTIONS"
    )
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization"
    )
  }

  if (req.method === "OPTIONS") {
    res.status(204).end()
    return
  }

  next()
}
