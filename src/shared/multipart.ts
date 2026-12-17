import { Readable } from "node:stream"
import type { Request } from "express"

import { ApiError } from "./api-error.ts"

/** Parses a `multipart/form-data` Express request into a Web `FormData`. */
export async function parseMultipartFormData(req: Request): Promise<FormData> {
  const contentType = req.headers["content-type"] ?? ""
  if (!contentType.includes("multipart/form-data")) {
    throw new ApiError(400, "Request must be multipart/form-data")
  }

  try {
    const bodyStream = Readable.toWeb(req) as unknown as BodyInit
    return await new Response(bodyStream, {
      headers: req.headers as HeadersInit,
    }).formData()
  } catch {
    throw new ApiError(400, "Invalid multipart form data")
  }
}
