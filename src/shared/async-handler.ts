import type { NextFunction, Request, RequestHandler, Response } from "express"

type AsyncController = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<void>

/**
 * Wraps an async controller so a rejected promise is forwarded to the
 * centralized error handler — controllers never write their own try/catch
 * response logic.
 */
export function asyncHandler(controller: AsyncController): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(controller(req, res, next)).catch(next)
  }
}
