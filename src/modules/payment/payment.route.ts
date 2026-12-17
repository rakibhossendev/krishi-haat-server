import { Router } from "express"

import { verifyAdmin } from "../../middlewares/verify-admin.ts"
import { verifyToken } from "../../middlewares/verify-token.ts"
import { getAdminPaymentsController } from "./payment.controller.ts"

export const paymentRouter = Router()

paymentRouter.get("/admin", verifyToken, verifyAdmin, getAdminPaymentsController)
