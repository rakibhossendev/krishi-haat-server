import { env } from "../config/env.config.ts"
import { ApiError } from "../shared/api-error.ts"

const REQUEST_TIMEOUT_MS = 15_000

export type SSLCommerzInitInput = {
  tranId: string
  totalAmount: number
  currency?: string
  productName: string
  productCategory: string
  buyerName: string
  buyerEmail: string
  buyerPhone: string
  deliveryAddress: string
  deliveryDistrict: string
}

export type SSLCommerzValidationResult = {
  status: "VALID" | "VALIDATED" | "FAILED" | "CANCELLED" | "INVALID_TRANSACTION"
  tranId: string
  valId: string
  amount: number
  currency: string
  cardType: string
}

function getGatewayBaseUrl(): string {
  return env.SSL_COMMERZ_IS_SANDBOX
    ? "https://sandbox.sslcommerz.com"
    : "https://securepay.sslcommerz.com"
}

function requireSSLCommerzCredentials(): {
  storeId: string
  storePassword: string
} {
  if (!env.SSL_COMMERZ_STORE_ID || !env.SSL_COMMERZ_STORE_PASSWORD) {
    throw new ApiError(
      503,
      "Payment gateway is not configured yet. Please add SSLCommerz store credentials."
    )
  }
  return {
    storeId: env.SSL_COMMERZ_STORE_ID,
    storePassword: env.SSL_COMMERZ_STORE_PASSWORD,
  }
}

function getCallbackUrls(): {
  successUrl: string
  failUrl: string
  cancelUrl: string
  ipnUrl: string
} {
  const base = env.SERVER_URL.replace(/\/$/, "")
  return {
    successUrl: env.SSL_COMMERZ_SUCCESS_URL ?? `${base}/api/payment/success`,
    failUrl: env.SSL_COMMERZ_FAIL_URL ?? `${base}/api/payment/fail`,
    cancelUrl: env.SSL_COMMERZ_CANCEL_URL ?? `${base}/api/payment/cancel`,
    ipnUrl: env.SSL_COMMERZ_IPN_URL ?? `${base}/api/payment/ipn`,
  }
}

/**
 * Initiates a hosted checkout session with SSLCommerz and returns `GatewayPageURL`.
 */
export async function initSSLCommerzPayment(
  input: SSLCommerzInitInput
): Promise<string> {
  const { storeId, storePassword } = requireSSLCommerzCredentials()
  const urls = getCallbackUrls()

  const body = new URLSearchParams({
    store_id: storeId,
    store_passwd: storePassword,
    total_amount: input.totalAmount.toFixed(2),
    currency: input.currency ?? "BDT",
    tran_id: input.tranId,
    success_url: urls.successUrl,
    fail_url: urls.failUrl,
    cancel_url: urls.cancelUrl,
    ipn_url: urls.ipnUrl,
    shipping_method: "Courier",
    product_name: input.productName.slice(0, 250),
    product_category: input.productCategory.slice(0, 100),
    product_profile: "general",
    cus_name: input.buyerName.slice(0, 50),
    cus_email: input.buyerEmail,
    cus_add1: input.deliveryAddress.slice(0, 100),
    cus_city: input.deliveryDistrict.slice(0, 50),
    cus_country: "Bangladesh",
    cus_phone: input.buyerPhone,
    ship_name: input.buyerName.slice(0, 50),
    ship_add1: input.deliveryAddress.slice(0, 100),
    ship_city: input.deliveryDistrict.slice(0, 50),
    ship_country: "Bangladesh",
    ship_postcode: "1000",
  })

  let response: Response
  try {
    response = await fetch(`${getGatewayBaseUrl()}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch (error) {
    console.error("[sslcommerz] Init request failed:", error)
    throw new ApiError(
      502,
      "Payment gateway is currently unreachable. Please try again later."
    )
  }

  const payload = (await response.json().catch(() => null)) as {
    status?: string
    failedreason?: string
    GatewayPageURL?: string
  } | null

  if (
    !response.ok ||
    payload?.status !== "SUCCESS" ||
    !payload.GatewayPageURL
  ) {
    console.error("[sslcommerz] Init rejected:", {
      httpStatus: response.status,
      gatewayStatus: payload?.status,
      reason: payload?.failedreason,
    })
    throw new ApiError(
      502,
      payload?.failedreason
        ? `Payment initiation failed: ${payload.failedreason}`
        : "Payment gateway failed to create checkout session"
    )
  }

  return payload.GatewayPageURL
}

/**
 * Verifies a transaction server-to-server using SSLCommerz's Order Validation API.
 */
export async function validateSSLCommerzPayment(
  valId: string
): Promise<SSLCommerzValidationResult> {
  const { storeId, storePassword } = requireSSLCommerzCredentials()

  const params = new URLSearchParams({
    val_id: valId,
    store_id: storeId,
    store_passwd: storePassword,
    format: "json",
  })

  let response: Response
  try {
    response = await fetch(
      `${getGatewayBaseUrl()}/validator/api/validationserverAPI.php?${params.toString()}`,
      {
        method: "GET",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }
    )
  } catch (error) {
    console.error("[sslcommerz] Validation request failed:", error)
    throw new ApiError(502, "Payment validation service unreachable")
  }

  const payload = (await response.json().catch(() => null)) as {
    status?: string
    tran_id?: string
    val_id?: string
    amount?: string | number
    currency?: string
    card_type?: string
  } | null

  if (!response.ok || !payload) {
    throw new ApiError(502, "Invalid response from payment validation API")
  }

  const statusUpper = String(payload.status ?? "").toUpperCase()
  const normalizedStatus: SSLCommerzValidationResult["status"] =
    statusUpper === "VALID"
      ? "VALID"
      : statusUpper === "VALIDATED"
        ? "VALIDATED"
        : statusUpper === "FAILED"
          ? "FAILED"
          : statusUpper === "CANCELLED"
            ? "CANCELLED"
            : "INVALID_TRANSACTION"

  return {
    status: normalizedStatus,
    tranId: String(payload.tran_id ?? ""),
    valId: String(payload.val_id ?? valId),
    amount: Number(payload.amount ?? 0),
    currency: String(payload.currency ?? "BDT").toUpperCase(),
    cardType: String(payload.card_type ?? "SSLCommerz"),
  }
}
