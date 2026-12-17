import type { RequestHandler } from "express"

/** JSON 404 for unknown routes — registered before the error handler. */
export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ success: false, message: "Route not found" })
}
