/**
 * Operational error carrying an HTTP status (400/401/403/404/500/…).
 *
 * Thrown from services and middlewares; the centralized error handler turns
 * it into `{ success: false, message }` — internals never reach the client.
 */
export class ApiError extends Error {
  readonly statusCode: number
  readonly details?: unknown

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message)
    this.name = "ApiError"
    this.statusCode = statusCode
    this.details = details

    // Keeps `instanceof` reliable if the compile target is ever downleveled.
    Object.setPrototypeOf(this, ApiError.prototype)
  }
}
