function getEnvValue(envName: string): string {
  const value = process.env[envName]?.trim()
  if (!value) {
    throw new Error(`Missing required environment variable: ${envName}`)
  }
  return value
}

function getClientBaseUrl(): string {
  const value = (
    process.env.CLIENT_SIDE_BASE_URL ?? process.env.CLIENT_URL
  )?.trim()
  if (!value) {
    throw new Error(
      "Missing required environment variable: CLIENT_SIDE_BASE_URL"
    )
  }
  return value
}

function getPort(defaultPort = 4000): number {
  const raw = process.env.PORT?.trim()
  if (!raw) return defaultPort
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error(`Invalid PORT environment variable: ${raw}`)
  }
  return parsed
}

function getOptionalEnvValue(envName: string): string | undefined {
  const value = process.env[envName]?.trim()
  return value ? value : undefined
}

export const env = {
  MONGODB_BASE_URL: getEnvValue("MONGODB_BASE_URL"),
  CLIENT_SIDE_BASE_URL: getClientBaseUrl(),
  SERVER_URL:
    getOptionalEnvValue("SERVER_URL") ??
    `http://localhost:${getPort(4000)}`,
  PORT: getPort(4000),
  IMAGEBB_API_KEY: getOptionalEnvValue("IMAGEBB_API_KEY"),
  STRIPE_SECRET_KEY: getOptionalEnvValue("STRIPE_SECRET_KEY"),
  STRIPE_WEBHOOK_SECRET: getOptionalEnvValue("STRIPE_WEBHOOK_SECRET"),
  GEMINI_API_KEY: getOptionalEnvValue("GEMINI_API_KEY"),
  GEMINI_MODEL: getOptionalEnvValue("GEMINI_MODEL") ?? "gemini-3.5-flash-lite",
}
