import dns from "node:dns"
import net from "node:net"
import { GoogleGenAI } from "@google/genai"

import { env } from "../config/env.config.ts"
import { ApiError } from "../shared/api-error.ts"

dns.setDefaultResultOrder("ipv4first")
net.setDefaultAutoSelectFamily(false)

const GEMINI_TIMEOUT_MS = 12_000
const FALLBACK_GEMINI_MODEL = "gemini-3.5-flash-lite"

let cachedClient: GoogleGenAI | null = null
let cachedApiKey: string | undefined

function getGeminiClient(): GoogleGenAI {
  const apiKey = env.GEMINI_API_KEY
  if (!apiKey) {
    throw new ApiError(
      503,
      "AI assistant is not configured yet. Please add GEMINI_API_KEY on the server."
    )
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey })
    cachedApiKey = apiKey
  }

  return cachedClient
}

export type GeminiGenerateInput = {
  systemInstruction: string
  prompt: string
  maxOutputTokens?: number
}

function sanitizeErrorMessage(rawMessage: string): string {
  return rawMessage.replace(/AIza[0-9A-Za-z_-]+/g, "[REDACTED]")
}

function getErrorStatus(error: unknown): number | undefined {
  return typeof (error as { status?: unknown })?.status === "number"
    ? (error as { status: number }).status
    : undefined
}

function isModelUnavailableOrTransient(
  status: number | undefined,
  message: string
): boolean {
  return (
    status === 503 ||
    status === 404 ||
    /unavailable|high demand|not found|fetch failed/i.test(message)
  )
}

async function callGeminiModelOnce(
  client: GoogleGenAI,
  model: string,
  input: GeminiGenerateInput
): Promise<string> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeoutId = setTimeout(() => {
      reject(new ApiError(504, "AI request timed out. Please try again."))
    }, GEMINI_TIMEOUT_MS)
  })

  try {
    const response = await Promise.race([
      client.models.generateContent({
        model,
        contents: input.prompt,
        config: {
          systemInstruction: input.systemInstruction,
          maxOutputTokens: input.maxOutputTokens ?? 600,
          temperature: 0.4,
        },
      }),
      timeoutPromise,
    ])

    const text = response.text?.trim()
    if (!text) {
      throw new ApiError(502, "AI service returned an empty response")
    }

    return text
  } finally {
    if (timeoutId) clearTimeout(timeoutId)
  }
}

async function callGeminiModel(
  client: GoogleGenAI,
  model: string,
  input: GeminiGenerateInput
): Promise<string> {
  try {
    return await callGeminiModelOnce(client, model, input)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const status = getErrorStatus(err)
    if (status === undefined && /fetch failed/i.test(msg)) {
      return await callGeminiModelOnce(client, model, input)
    }
    throw err
  }
}

/**
 * Generates text using the official `@google/genai` SDK with a strict timeout,
 * automatic fallback to `gemini-3.5-flash-lite` if a custom model is unavailable,
 * and safe error mapping (never leaks `GEMINI_API_KEY` or raw stack traces).
 */
export async function generateGeminiText(
  input: GeminiGenerateInput
): Promise<string> {
  const client = getGeminiClient()

  try {
    try {
      return await callGeminiModel(client, env.GEMINI_MODEL, input)
    } catch (primaryError) {
      const primaryMessage =
        primaryError instanceof Error
          ? primaryError.message
          : String(primaryError)
      const primaryStatus =
        primaryError instanceof ApiError
          ? primaryError.statusCode
          : getErrorStatus(primaryError)

      const canFallback =
        env.GEMINI_MODEL !== FALLBACK_GEMINI_MODEL &&
        (primaryStatus === 504 ||
          isModelUnavailableOrTransient(primaryStatus, primaryMessage))

      if (canFallback || (env.GEMINI_MODEL === FALLBACK_GEMINI_MODEL && primaryStatus === undefined && /fetch failed/i.test(primaryMessage))) {
        const nextModel =
          env.GEMINI_MODEL !== FALLBACK_GEMINI_MODEL
            ? FALLBACK_GEMINI_MODEL
            : env.GEMINI_MODEL
        console.warn("[gemini] Primary request failed, retrying with model:", {
          primaryModel: env.GEMINI_MODEL,
          nextModel,
          status: primaryStatus,
        })
        return await callGeminiModel(client, nextModel, input)
      }

      throw primaryError
    }
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }

    const message = sanitizeErrorMessage(
      error instanceof Error ? error.message : String(error)
    )
    const status = getErrorStatus(error)

    if (status === 429 || /quota|rate.?limit|resource.?exhausted/i.test(message)) {
      throw new ApiError(
        429,
        "AI service is currently at capacity. Please try again shortly."
      )
    }

    if (
      status === 401 ||
      status === 403 ||
      /api.?key|permission|unauthorized|invalid.?argument/i.test(message)
    ) {
      console.error("[gemini] Authentication or configuration error:", {
        status,
      })
      throw new ApiError(
        502,
        "AI service authentication failed. Please check the server Gemini configuration."
      )
    }

    if (status === 503 || /unavailable|high demand/i.test(message)) {
      console.error("[gemini] Upstream model unavailable:", { status })
      throw new ApiError(
        503,
        "AI model is experiencing high demand right now. Please try again in a moment."
      )
    }

    console.error("[gemini] Generation error:", { status, message })
    throw new ApiError(502, "AI service is temporarily unavailable")
  }
}
