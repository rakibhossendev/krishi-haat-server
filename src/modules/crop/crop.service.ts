import { type StoredCrop } from "../../lib/db.ts"
import { findActiveCrops } from "./crop.repository.ts"

/** Lists active crops for public marketplace filters and operator batch forms. */
export async function getActiveCrops(): Promise<StoredCrop[]> {
  return findActiveCrops()
}
