import { ObjectId } from "mongodb"

import { batchesCollection, type StoredBatch } from "../../lib/db.ts"

export type NewBatchDocument = Omit<StoredBatch, "_id">

/** Inserts a new harvest batch into the `batches` collection. */
export async function insertBatch(
  document: NewBatchDocument
): Promise<StoredBatch> {
  const _id = new ObjectId()
  const batch: StoredBatch = { _id, ...document }
  await batchesCollection.insertOne(batch)
  return batch
}
