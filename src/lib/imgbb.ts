import { env } from "../config/env.config.ts"
import { ApiError } from "../shared/api-error.ts"

const ALLOWED_IMAGE_MIME_TYPES = new Set<string>([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
])

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB

export type ImgBBUploadResult = {
  url: string
  deleteUrl?: string
}

/** Validates image MIME type and size before calling ImageBB. */
export function validateImageFile(file: File): void {
  if (!ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new ApiError(
      400,
      "Invalid image type. Allowed formats: JPEG, PNG, WebP, or GIF"
    )
  }

  if (file.size <= 0) {
    throw new ApiError(400, "Image file cannot be empty")
  }

  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    throw new ApiError(400, "Image size must not exceed 5 MB")
  }
}

/**
 * Uploads an image file to ImageBB from the server so `IMAGEBB_API_KEY` never
 * reaches the browser.
 *
 * Note: ImageBB's v1 API returns `delete_url` as an HTML confirmation page
 * rather than a REST deletion endpoint, so automated API rollback of an
 * uploaded image is not supported by ImageBB v1.
 */
export async function uploadImageToImgBB(
  file: File
): Promise<ImgBBUploadResult> {
  validateImageFile(file)

  if (!env.IMAGEBB_API_KEY) {
    throw new ApiError(503, "Image upload service is not configured")
  }

  const buffer = Buffer.from(await file.arrayBuffer())
  const base64Image = buffer.toString("base64")

  const body = new FormData()
  body.append("image", base64Image)
  if (file.name) {
    body.append("name", file.name)
  }

  let response: Response
  try {
    response = await fetch(
      `https://api.imgbb.com/1/upload?key=${encodeURIComponent(env.IMAGEBB_API_KEY)}`,
      {
        method: "POST",
        body,
      }
    )
  } catch (error) {
    console.error("[imgbb] Upload request failed:", error)
    throw new ApiError(502, "Failed to upload image to image host")
  }

  const payload = (await response.json().catch(() => null)) as {
    success?: boolean
    data?: { url?: string; delete_url?: string }
    error?: { message?: string; code?: number }
  } | null

  if (!response.ok || !payload?.success || !payload.data?.url) {
    const upstreamMessage = payload?.error?.message
    console.error("[imgbb] Unexpected upload response:", {
      status: response.status,
      success: payload?.success,
      error: payload?.error,
    })
    throw new ApiError(
      502,
      upstreamMessage
        ? `Image upload failed: ${upstreamMessage}`
        : "Failed to upload image to image host"
    )
  }

  return {
    url: payload.data.url,
    deleteUrl: payload.data.delete_url,
  }
}
