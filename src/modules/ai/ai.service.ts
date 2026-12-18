import { batchesCollection, cropsCollection } from "../../lib/db.ts"
import { generateGeminiText } from "../../lib/gemini.ts"
import { ApiError } from "../../shared/api-error.ts"
import { findActiveCropById } from "../crop/crop.repository.ts"
import {
  validateAssistantBody,
  validateBatchDescriptionBody,
} from "./ai.validation.ts"

const RATE_WINDOW_MS = 60_000
const RATE_MAX_REQUESTS = 15
const rateBuckets = new Map<string, number[]>()

function enforceRateLimit(userEmail: string): void {
  const now = Date.now()
  const recent = (rateBuckets.get(userEmail) ?? []).filter(
    (ts) => now - ts < RATE_WINDOW_MS
  )
  if (recent.length >= RATE_MAX_REQUESTS) {
    throw new ApiError(
      429,
      "Too many AI requests. Please wait a minute before trying again."
    )
  }
  recent.push(now)
  rateBuckets.set(userEmail, recent)
}

/**
 * Answers buyer/marketplace & general crop questions using real open batches
 * and active crops from MongoDB. Never exposes private customer data and never
 * fabricates stock, prices, or guaranteed agricultural yields.
 */
export async function askHarvestAssistant(
  rawBody: unknown,
  userEmail: string
): Promise<{ reply: string }> {
  const { message } = validateAssistantBody(rawBody)
  enforceRateLimit(userEmail)

  const [openBatches, activeCrops] = await Promise.all([
    batchesCollection
      .find(
        { status: "open", availableKg: { $gt: 0 } },
        {
          projection: {
            title: 1,
            cropName: 1,
            category: 1,
            district: 1,
            harvestDate: 1,
            availableKg: 1,
            minOrderKg: 1,
            pricePerKg: 1,
            deliveryCharge: 1,
            farmName: 1,
          },
          sort: { harvestDate: 1 },
          limit: 20,
        }
      )
      .toArray(),
    cropsCollection
      .find(
        { isActive: true },
        { projection: { name: 1, category: 1, season: 1 }, sort: { name: 1 } }
      )
      .toArray(),
  ])

  const batchContext =
    openBatches.length === 0
      ? "No open harvest batches with available kg right now."
      : openBatches
          .map(
            (b) =>
              `- ${b.title} | Crop: ${b.cropName} (${b.category}) | District: ${b.district} | Harvest: ${new Date(b.harvestDate).toISOString().slice(0, 10)} | Price: BDT ${b.pricePerKg}/kg | Available: ${b.availableKg} kg | Min Order: ${b.minOrderKg} kg | Delivery: BDT ${b.deliveryCharge} | Farm: ${b.farmName}`
          )
          .join("\n")

  const cropContext =
    activeCrops.length === 0
      ? "None"
      : activeCrops
          .map((c) => `${c.name} (${c.category}, season: ${c.season})`)
          .join("; ")

  const systemInstruction = [
    "You are KrishiHaat's Harvest & Marketplace Assistant for Bangladesh.",
    "Rules:",
    "1. Only recommend harvest batches that appear in the PROVIDED OPEN BATCHES list below. Never invent batch titles, prices, available kg, or order statuses.",
    "2. If no open batch matches the user's request, state that clearly.",
    "3. You may share general crop information, storage tips, and general harvest guidance, but clearly note that it is general guidance rather than verified agronomic/disease diagnosis, and never invent guaranteed yields or market prices.",
    "4. Keep answers concise, friendly, and formatted in clean plain text (no raw HTML). Respond in English or Bengali matching the user's language.",
  ].join("\n")

  const prompt = [
    "ACTIVE CROPS:",
    cropContext,
    "",
    "PROVIDED OPEN BATCHES:",
    batchContext,
    "",
    "USER QUESTION:",
    message,
  ].join("\n")

  const reply = await generateGeminiText({
    systemInstruction,
    prompt,
    maxOutputTokens: 600,
  })

  return { reply }
}

/**
 * Generates an editable English or Bengali harvest batch description for a
 * verified operator using the real active crop from MongoDB.
 */
export async function generateBatchDescription(
  rawBody: unknown,
  operatorEmail: string,
  farmName: string
): Promise<{ description: string }> {
  const input = validateBatchDescriptionBody(rawBody)
  enforceRateLimit(operatorEmail)

  const crop = await findActiveCropById(input.cropId)
  if (!crop) {
    throw new ApiError(400, "Selected crop does not exist or is inactive")
  }

  const languageName = input.language === "bn" ? "Bengali" : "English"

  const systemInstruction = [
    "You write concise, honest farm-to-home harvest batch descriptions for KrishiHaat (Bangladesh).",
    `Write the description in ${languageName}.`,
    "Length: 2 to 4 clear sentences (under 500 characters). Plain text only, no markdown headings or bullet spam.",
    "Do not invent certifications, organic claims, or guaranteed yields that were not provided.",
  ].join("\n")

  const details = [
    `Crop: ${crop.name} (${crop.category}, season: ${crop.season})`,
    `Farm/Cooperative: ${farmName || "Verified Farmer Group"}`,
    input.title ? `Batch Title: ${input.title}` : null,
    input.district ? `District: ${input.district}` : null,
    input.harvestDate ? `Expected Harvest Date: ${input.harvestDate}` : null,
    input.totalKg ? `Total Quantity: ${input.totalKg} kg` : null,
    input.pricePerKg ? `Price: BDT ${input.pricePerKg}/kg` : null,
  ]
    .filter(Boolean)
    .join("\n")

  const description = await generateGeminiText({
    systemInstruction,
    prompt: `Write a harvest batch description from these verified details:\n${details}`,
    maxOutputTokens: 280,
  })

  return { description }
}
