import type { ErrorRequestHandler } from "express"

import { ApiError } from "../shared/api-error.ts"

/**
 * Centralized error handler — registered after every route.
 *
 * - `ApiError` → its own status and message.
 * - Anything else → logged server-side (full error in development, message
 *   only in production) and answered with a generic 500, so stack traces and
 *   database details never reach the client.
 */
export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  req,
  res,
  next
) => {
  if (res.headersSent) {
    next(error)
    return
  }

  if (error instanceof ApiError) {
    if (process.env.NODE_ENV !== "production" && error.details !== undefined) {
      console.error(`[error] ${req.method} ${req.originalUrl}`, {
        message: error.message,
        details: error.details,
      })
    }
    res.status(error.statusCode).json({ success: false, message: error.message })
    return
  }

  if (process.env.NODE_ENV === "production") {
    console.error(
      `[error] ${req.method} ${req.originalUrl}:`,
      error instanceof Error ? error.message : "Unknown error"
    )
  } else {
    console.error(`[error] ${req.method} ${req.originalUrl}:`, error)
  }

  res.status(500).json({ success: false, message: "Internal server error" })
}
