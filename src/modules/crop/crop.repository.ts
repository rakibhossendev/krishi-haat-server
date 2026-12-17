import type { ObjectId } from "mongodb"
import { cropsCollection, type StoredCrop } from "../../lib/db.ts"

const CROP_PROJECTION = {
  _id: 1,
  name: 1,
  category: 1,
  image: 1,
  season: 1,
  description: 1,
  isActive: 1,
  createdAt: 1,
} as const

/** Returns all active crops sorted alphabetically by name. */
export async function findActiveCrops(): Promise<StoredCrop[]> {
  return cropsCollection
    .find({ isActive: true }, { projection: CROP_PROJECTION, sort: { name: 1 } })
    .toArray()
}

/** Finds a single active crop by ObjectId (or string hex ID) (returns null if missing or inactive). */
export async function findActiveCropById(
  cropId: ObjectId
): Promise<StoredCrop | null> {
  return cropsCollection.findOne(
    {
      _id: { $in: [cropId, cropId.toHexString()] } as unknown as ObjectId,
      isActive: true,
    },
    { projection: CROP_PROJECTION }
  )
}
