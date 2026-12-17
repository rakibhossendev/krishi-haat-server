import { ApiError } from "../../shared/api-error.ts"
import { ApiResponse } from "../../shared/api-response.ts"
import { asyncHandler } from "../../shared/async-handler.ts"
import { parseMultipartFormData } from "../../shared/multipart.ts"
import {
  deleteUser,
  getMyProfile,
  getUsers,
  setOperatorVerification,
  updateMyProfile,
} from "./user.service.ts"

/** GET /api/users/me — returns the authenticated user's profile. */
export const getMyProfileController = asyncHandler(async (req, res) => {
  const profile = await getMyProfile(req.user?.email)

  const response = new ApiResponse(
    200,
    "Profile retrieved successfully",
    profile
  )
  response.send(res)
})

/** PATCH /api/users/me — updates the authenticated user's editable profile fields. */
export const updateMyProfileController = asyncHandler(async (req, res) => {
  const contentType = req.headers["content-type"] ?? ""
  let payload: FormData | Record<string, unknown>

  if (contentType.includes("multipart/form-data")) {
    payload = await parseMultipartFormData(req)
  } else if (
    typeof req.body === "object" &&
    req.body !== null &&
    !Array.isArray(req.body)
  ) {
    payload = req.body as Record<string, unknown>
  } else {
    throw new ApiError(400, "Invalid request body")
  }

  const updated = await updateMyProfile(req.user?.email, payload)

  const response = new ApiResponse(
    200,
    "Profile updated successfully",
    updated
  )
  response.send(res)
})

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

/**
 * PATCH /api/users/:userId/verification — updates an operator's `isVerified`
 * status and returns the updated user document.
 */
export const updateOperatorVerificationController = asyncHandler(
  async (req, res) => {
    const updatedUser = await setOperatorVerification(
      req.params.userId,
      req.body
    )

    const response = new ApiResponse(
      200,
      updatedUser.isVerified
        ? "Operator verified successfully"
        : "Operator unverified successfully",
      updatedUser
    )
    response.send(res)
  }
)

/**
 * DELETE /api/users/:userId — deletes a user account (excluding self and
 * accounts referenced by business records) and returns the deleted summary.
 */
export const deleteUserController = asyncHandler(async (req, res) => {
  const deletedUser = await deleteUser(req.params.userId, req.user?.email)

  const response = new ApiResponse(
    200,
    "User deleted successfully",
    deletedUser
  )
  response.send(res)
})
