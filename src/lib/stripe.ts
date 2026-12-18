import Stripe from "stripe"

import { env } from "../config/env.config.ts"
import { ApiError } from "../shared/api-error.ts"

const STRIPE_CURRENCY = "bdt"
const MIN_BDT_CHARGE = 60

let cachedStripe: Stripe | null = null
let cachedSecretKey: string | undefined

export function getStripeClient(): Stripe {
  const secretKey = env.STRIPE_SECRET_KEY
  if (!secretKey) {
    throw new ApiError(
      503,
      "Stripe payment gateway is not configured yet. Please add STRIPE_SECRET_KEY on the server."
    )
  }

  if (!cachedStripe || cachedSecretKey !== secretKey) {
    cachedStripe = new Stripe(secretKey)
    cachedSecretKey = secretKey
  }

  return cachedStripe
}

export type CreateStripeCheckoutInput = {
  orderId: string
  tranId: string
  batchId: string
  batchTitle: string
  cropName: string
  quantityKg: number
  totalAmount: number
  buyerEmail: string
  idempotencyKey?: string
}

export type StripeCheckoutSessionResult = {
  sessionId: string
  checkoutUrl: string
  paymentIntentId?: string
}

/**
 * Converts a BDT amount to Stripe minor units (poisha = BDT * 100).
 */
export function toStripeMinorAmount(amountBdt: number): number {
  return Math.round(amountBdt * 100)
}

/**
 * Creates a hosted Stripe Checkout Session using server-computed BDT totals.
 * Never trusts client-submitted amounts or payment statuses.
 */
export async function createStripeCheckoutSession(
  input: CreateStripeCheckoutInput
): Promise<StripeCheckoutSessionResult> {
  const stripe = getStripeClient()

  if (!Number.isFinite(input.totalAmount) || input.totalAmount < MIN_BDT_CHARGE) {
    throw new ApiError(
      400,
      `Minimum Stripe checkout amount is ৳${MIN_BDT_CHARGE} BDT`
    )
  }

  const unitAmount = toStripeMinorAmount(input.totalAmount)
  const clientBase = env.CLIENT_SIDE_BASE_URL.replace(/\/$/, "")

  const metadata: Record<string, string> = {
    orderId: input.orderId,
    tranId: input.tranId,
    batchId: input.batchId,
    buyerEmail: input.buyerEmail,
  }

  const idempotencyKey =
    input.idempotencyKey ?? `checkout_${input.orderId}_${input.tranId}`

  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        customer_email: input.buyerEmail,
        client_reference_id: input.orderId,
        metadata,
        payment_intent_data: {
          metadata,
        },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: STRIPE_CURRENCY,
              unit_amount: unitAmount,
              product_data: {
                name: `${input.batchTitle} (${input.quantityKg} kg)`,
                description: `KrishiHaat harvest pre-order — ${input.cropName} (Ref: ${input.tranId})`,
              },
            },
          },
        ],
        success_url: `${clientBase}/payment/success?orderId=${encodeURIComponent(input.orderId)}&tranId=${encodeURIComponent(input.tranId)}&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${clientBase}/payment/cancel?orderId=${encodeURIComponent(input.orderId)}&tranId=${encodeURIComponent(input.tranId)}`,
      },
      { idempotencyKey }
    )

    if (!session.url) {
      throw new ApiError(502, "Stripe did not return a checkout URL")
    }

    const paymentIntentId =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id

    return {
      sessionId: session.id,
      checkoutUrl: session.url,
      paymentIntentId,
    }
  } catch (error) {
    if (error instanceof ApiError) throw error

    if (error instanceof Stripe.errors.StripeError) {
      console.error("[stripe] Checkout session creation error:", {
        type: error.type,
        code: error.code,
        statusCode: error.statusCode,
      })
      if (error.statusCode === 401 || error.statusCode === 403) {
        throw new ApiError(
          502,
          "Stripe authentication failed. Please check STRIPE_SECRET_KEY."
        )
      }
      if (error.statusCode === 400) {
        throw new ApiError(400, error.message || "Invalid Stripe checkout request")
      }
    } else {
      console.error("[stripe] Unexpected checkout error")
    }

    throw new ApiError(502, "Could not initiate Stripe checkout session")
  }
}

/**
 * Verifies Stripe webhook signature against the raw request Buffer.
 */
export function constructStripeWebhookEvent(
  rawBody: Buffer,
  signature: string
): Stripe.Event {
  const stripe = getStripeClient()
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET

  if (!webhookSecret) {
    throw new ApiError(
      503,
      "Stripe webhook secret is not configured on the server"
    )
  }

  try {
    return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid signature"
    console.warn("[stripe:webhook] Signature verification failed:", {
      reason: message,
      rawBodyBytes: rawBody.length,
    })
    throw new ApiError(400, `Webhook signature verification failed: ${message}`)
  }
}

export type { Stripe }
