import { Router } from "express"

import { getActiveCropsController } from "./crop.controller.ts"

export const cropRouter = Router()

cropRouter.get("/", getActiveCropsController)
