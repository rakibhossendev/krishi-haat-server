function getEnvValue(envName: string): string {
  const value = process.env[envName]
  if (!value) {
    throw new Error(`Missing required environment variable: ${envName}`)
  }
  return value
}

export const env = {
  MONGODB_BASE_URL: getEnvValue("MONGODB_BASE_URL"),
  JWT_SECRET: getEnvValue("JWT_SECRET"),
}
