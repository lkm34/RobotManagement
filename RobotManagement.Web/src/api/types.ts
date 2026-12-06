/** Robot model type, serialized by the API as a string enum. */
export type RobotModelType = 'A' | 'B' | 'C'

export const ROBOT_MODEL_TYPES: readonly RobotModelType[] = ['A', 'B', 'C']

/** Mirrors RobotResponseDto. */
export interface Robot {
  id: number
  name: string
  model: string
  modelType: RobotModelType
  isOnline: boolean
  operatingTemperature: number
}

/**
 * Mirrors CreateRobotDto. operatingTemperature is required; modelType defaults
 * to "A" server-side when omitted.
 */
export interface CreateRobotRequest {
  name: string
  model: string
  operatingTemperature: number
  modelType?: RobotModelType
}

/**
 * Mirrors UpdateRobotDto. All fields are required. isOnline is not part of
 * PUT; it changes only through PATCH /status.
 */
export interface UpdateRobotRequest {
  name: string
  model: string
  modelType: RobotModelType
  operatingTemperature: number
}

/** Mirrors UpdateRobotStatusDto. */
export interface UpdateRobotStatusRequest {
  isOnline: boolean
}

/** ASP.NET Core (Validation)ProblemDetails. */
export interface ProblemDetails {
  type?: string
  title?: string
  status?: number
  detail?: string
  errors?: Record<string, string[]>
}

/** Field errors keyed by camelCase field name. */
export type FieldErrors = Partial<Record<string, string[]>>

/** Validation limits mirrored from the API DTOs. */
export const ROBOT_RULES = {
  nameMin: 2,
  nameMax: 100,
  modelMax: 100,
  tempMin: -50,
  tempMax: 200,
} as const

/** Body of POST /api/auth/login. */
export interface LoginRequest {
  email: string
  password: string
}

/** Response of GET /api/auth/me. */
export interface CurrentUser {
  email: string
  roles: string[]
}

/** Body of POST /api/auth/change-password. */
export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
}

/** Password policy mirrored from the API (client-side check only). */
export const AUTH_RULES = {
  passwordMin: 12,
} as const
