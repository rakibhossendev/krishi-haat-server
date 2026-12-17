import type { NextFunction, Request, Response } from "express"

import { env } from "../config/env.config.ts"

const ALLOWED_METHODS = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
const ALLOWED_HEADERS = "Authorization, Content-Type, Accept"
const PREFLIGHT_MAX_AGE_SECONDS = "86400"

/**
 * CORS with an explicit origin allowlist (AGENTS §D): only the configured
 * client app may call this API from a browser. Requests without an Origin
 * header (curl, server-to-server) pass through untouched.
 */
export function cors(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin
  const isAllowed = origin === env.CLIENT_URL

  if (isAllowed) {
    res.setHeader("Access-Control-Allow-Origin", env.CLIENT_URL)
    res.setHeader("Vary", "Origin")
    res.setHeader("Access-Control-Allow-Methods", ALLOWED_METHODS)
    res.setHeader("Access-Control-Allow-Headers", ALLOWED_HEADERS)
    res.setHeader("Access-Control-Allow-Credentials", "true")
    res.setHeader("Access-Control-Max-Age", PREFLIGHT_MAX_AGE_SECONDS)
  }

  if (req.method === "OPTIONS") {
    res.status(204).end()
    return
  }

  next()
}
