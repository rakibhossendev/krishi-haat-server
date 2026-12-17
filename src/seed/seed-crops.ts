import { ObjectId } from "mongodb"

import {
  client,
  connectDB,
  cropsCollection,
  type CropCategory,
} from "../lib/db.ts"

type SeedCrop = {
  name: string
  category: CropCategory
  image: string
  season: string
  description: string
  isActive: boolean
}

const DEFAULT_CROPS: readonly SeedCrop[] = [
  {
    name: "Himsagar Mango",
    category: "Fruit",
    image:
      "https://images.unsplash.com/photo-1553279768-865429fa0078?auto=format&fit=crop&w=800&q=80",
    season: "May to July",
    description:
      "Aromatic, fiberless Rajshahi and Chapainawabganj Himsagar mangoes.",
    isActive: true,
  },
  {
    name: "Dinajpur Lychee",
    category: "Fruit",
    image:
      "https://images.unsplash.com/photo-1591206369811-4eeb2f03bc95?auto=format&fit=crop&w=800&q=80",
    season: "May to June",
    description: "Juicy Bedana and Bombai lychees from Dinajpur orchards.",
    isActive: true,
  },
  {
    name: "Chinigura Aromatic Rice",
    category: "Rice & Grain",
    image:
      "https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=800&q=80",
    season: "November to January",
    description:
      "Fine-grain fragrant Chinigura rice ideal for polao and traditional dishes.",
    isActive: true,
  },
  {
    name: "Sundarbans Raw Honey",
    category: "Honey & Dairy",
    image:
      "https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=800&q=80",
    season: "April to June",
    description:
      "Unprocessed multifloral honey harvested ethically from the Sundarbans.",
    isActive: true,
  },
  {
    name: "Padma Katla Fish",
    category: "Fish",
    image:
      "https://images.unsplash.com/photo-1534043464124-3be32fe000c9?auto=format&fit=crop&w=800&q=80",
    season: "Year-round",
    description:
      "Fresh river Katla packed with crushed ice directly from local landing ghats.",
    isActive: true,
  },
  {
    name: "Bogura Red Chili",
    category: "Spice",
    image:
      "https://images.unsplash.com/photo-1588252303782-cb80119abd6d?auto=format&fit=crop&w=800&q=80",
    season: "February to April",
    description: "Sun-dried vibrant red chilies grown along the Jamuna chars.",
    isActive: true,
  },
  {
    name: "Narsingdi Lotkon",
    category: "Fruit",
    image:
      "https://images.unsplash.com/photo-1610832958506-aa56368176cf?auto=format&fit=crop&w=800&q=80",
    season: "June to August",
    description: "Sweet and tangy Burmese grape harvested in Narsingdi.",
    isActive: true,
  },
  {
    name: "Sylhet Shatkora",
    category: "Vegetable",
    image:
      "https://images.unsplash.com/photo-1590502593747-42a996133562?auto=format&fit=crop&w=800&q=80",
    season: "July to October",
    description: "Fragrant citrus vegetable prized in Sylheti curries.",
    isActive: true,
  },
]

async function seedCrops(): Promise<void> {
  await connectDB()
  const now = new Date()

  let upserted = 0
  for (const crop of DEFAULT_CROPS) {
    const result = await cropsCollection.updateOne(
      { name: crop.name },
      {
        $set: {
          category: crop.category,
          image: crop.image,
          season: crop.season,
          description: crop.description,
          isActive: crop.isActive,
          updatedAt: now,
        },
        $setOnInsert: {
          _id: new ObjectId(),
          name: crop.name,
          createdAt: now,
        },
      },
      { upsert: true }
    )
    if (result.upsertedCount > 0) {
      upserted += 1
    }
  }

  console.log(
    `Crops seed complete: ${DEFAULT_CROPS.length} processed (${upserted} inserted).`
  )
}

seedCrops()
  .catch((error) => {
    console.error("Failed to seed crops:", error)
    process.exitCode = 1
  })
  .finally(async () => {
    await client.close()
  })
