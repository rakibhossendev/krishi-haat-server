import type { Response } from "express"

export type PaginationMeta = {
  total: number
  page: number
  limit: number
  totalPages: number
}

/**
 * Consistent success envelope for every controller:
 * `{ success, message, data?, pagination? }`.
 *
 * The HTTP status travels with the object but is applied by `send()`, so it
 * is never serialized into the response body.
 */
export class ApiResponse<T> {
  readonly statusCode: number
  readonly success = true
  readonly message: string
  readonly data?: T
  readonly pagination?: PaginationMeta

  constructor(
    statusCode: number,
    message: string,
    data?: T,
    pagination?: PaginationMeta
  ) {
    this.statusCode = statusCode
    this.message = message
    this.data = data
    this.pagination = pagination
  }

  send(res: Response): void {
    const body: {
      success: true
      message: string
      data?: T
      pagination?: PaginationMeta
    } = {
      success: this.success,
      message: this.message,
    }

    if (this.data !== undefined) {
      body.data = this.data
    }
    if (this.pagination !== undefined) {
      body.pagination = this.pagination
    }

    res.status(this.statusCode).json(body)
  }
}
