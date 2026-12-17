import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import { getUsers } from "./user.service.ts"

/**
 * GET /api/users — reads the query string, delegates validation and data
 * access to the service, and answers with the shared success envelope.
 */
export const getUsersController = asyncHandler(async (req, res) => {
  const result = await getUsers(req.query)

  const response = new ApiResponse(
    200,
    "Users retrieved successfully",
    result.users,
    result.pagination
  )
  response.send(res)
})
