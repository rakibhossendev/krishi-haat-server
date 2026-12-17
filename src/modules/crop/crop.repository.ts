import { ObjectId } from "mongodb"

import {
  batchesCollection,
  cropsCollection,
  type CropCategory,
  type StoredCrop,
} from "../../lib/db.ts"

export type AdminCropSummary = StoredCrop & {
  batchesCount: number
}

export type NewCropDocument = Omit<StoredCrop, "_id">

export type UpdateCropFields = {
  name: string
  category: CropCategory
  image: string
  season: string
  description: string
  isActive: boolean
  updatedAt: Date
}

const CROP_PROJECTION = {
  _id: 1,
  name: 1,
  category: 1,
  image: 1,
  season: 1,
  description: 1,
  isActive: 1,
  createdAt: 1,
  updatedAt: 1,
} as const

function idVariants(id: ObjectId | string): Array<ObjectId | string> {
  const hex = typeof id === "string" ? id : id.toHexString()
  return ObjectId.isValid(hex) ? [new ObjectId(hex), hex] : [hex]
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

/** Returns all active crops sorted alphabetically by name. */
export async function findActiveCrops(): Promise<StoredCrop[]> {
  return cropsCollection
    .find({ isActive: true }, { projection: CROP_PROJECTION, sort: { name: 1 } })
    .toArray()
}

/** Returns all crops (active + inactive) with batch usage count for Admin. */
export async function findAllCropsWithUsage(): Promise<AdminCropSummary[]> {
  const crops = await cropsCollection
    .find({}, { projection: CROP_PROJECTION, sort: { createdAt: -1, name: 1 } })
    .toArray()

  if (crops.length === 0) return []

  const cropIds = crops.flatMap((crop) => idVariants(crop._id))
  const usageRows = await batchesCollection
    .aggregate<{ _id: ObjectId | string; count: number }>([
      { $match: { cropId: { $in: cropIds } } },
      { $group: { _id: "$cropId", count: { $sum: 1 } } },
    ])
    .toArray()

  const usageMap = new Map<string, number>()
  for (const row of usageRows) {
    const key = String(row._id)
    usageMap.set(key, (usageMap.get(key) ?? 0) + row.count)
  }

  return crops.map((crop) => ({
    ...crop,
    batchesCount: usageMap.get(String(crop._id)) ?? 0,
  }))
}

/** Finds a single active crop by ObjectId (or string hex ID). */
export async function findActiveCropById(
  cropId: ObjectId
): Promise<StoredCrop | null> {
  return cropsCollection.findOne(
    {
      _id: { $in: idVariants(cropId) } as unknown as ObjectId,
      isActive: true,
    },
    { projection: CROP_PROJECTION }
  )
}

/** Finds any crop (active or inactive) by ObjectId. */
export async function findCropById(
  cropId: ObjectId
): Promise<StoredCrop | null> {
  return cropsCollection.findOne(
    { _id: { $in: idVariants(cropId) } as unknown as ObjectId },
    { projection: CROP_PROJECTION }
  )
}

/** Checks if another crop already uses the given name (case-insensitive). */
export async function findCropByName(
  name: string,
  excludeId?: ObjectId
): Promise<StoredCrop | null> {
  const filter: Record<string, unknown> = {
    name: { $regex: `^${escapeRegExp(name)}$`, $options: "i" },
  }
  if (excludeId) {
    filter._id = { $nin: idVariants(excludeId) }
  }
  return cropsCollection.findOne(filter, { projection: CROP_PROJECTION })
}

export async function insertCrop(doc: NewCropDocument): Promise<StoredCrop> {
  const _id = new ObjectId()
  const crop: StoredCrop = { _id, ...doc }
  await cropsCollection.insertOne(crop)
  return crop
}

export async function updateCropById(
  cropId: ObjectId,
  fields: UpdateCropFields
): Promise<StoredCrop | null> {
  return cropsCollection.findOneAndUpdate(
    { _id: { $in: idVariants(cropId) } as unknown as ObjectId },
    { $set: fields },
    { returnDocument: "after", projection: CROP_PROJECTION }
  )
}

export async function updateCropStatusById(
  cropId: ObjectId,
  isActive: boolean
): Promise<StoredCrop | null> {
  return cropsCollection.findOneAndUpdate(
    { _id: { $in: idVariants(cropId) } as unknown as ObjectId },
    { $set: { isActive, updatedAt: new Date() } },
    { returnDocument: "after", projection: CROP_PROJECTION }
  )
}

export async function countBatchesUsingCrop(cropId: ObjectId): Promise<number> {
  return batchesCollection.countDocuments({
    cropId: { $in: idVariants(cropId) } as unknown as ObjectId,
  })
}

export async function deleteCropById(
  cropId: ObjectId
): Promise<StoredCrop | null> {
  return cropsCollection.findOneAndDelete(
    { _id: { $in: idVariants(cropId) } as unknown as ObjectId },
    { projection: CROP_PROJECTION }
  )
}
