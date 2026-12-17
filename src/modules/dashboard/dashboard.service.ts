import {
  aggregateAdminDashboard,
  aggregateOperatorDashboard,
  aggregateUserDashboard,
} from "./dashboard.repository.ts"
import type {
  AdminDashboardStats,
  OperatorDashboardStats,
  UserDashboardStats,
} from "./dashboard.types.ts"

export function getAdminDashboardStats(): Promise<AdminDashboardStats> {
  return aggregateAdminDashboard()
}

export function getOperatorDashboardStats(
  operatorEmail: string,
  isVerified: boolean
): Promise<OperatorDashboardStats> {
  return aggregateOperatorDashboard(operatorEmail, isVerified)
}

export function getUserDashboardStats(
  buyerEmail: string
): Promise<UserDashboardStats> {
  return aggregateUserDashboard(buyerEmail)
}
