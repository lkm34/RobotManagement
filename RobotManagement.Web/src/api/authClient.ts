import { ApiError, apiRequest, jsonBody } from './robotsClient'
import type { ChangePasswordRequest, CurrentUser, LoginRequest } from './types'

const BASE_URL = '/api/auth'

function isCurrentUser(value: unknown): value is CurrentUser {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as Partial<CurrentUser>
  return typeof candidate.email === 'string' && Array.isArray(candidate.roles)
}

/**
 * Cookie-session auth endpoints. Errors reject as ApiError (status 0 for a
 * network failure). A 401 here never triggers the robots unauthorized handler:
 * a failed login is not an expired session.
 */
export const authClient = {
  /** The signed-in user, or null when there is no valid session (401). */
  async me(): Promise<CurrentUser | null> {
    let response: Response
    try {
      response = await apiRequest(`${BASE_URL}/me`, { method: 'GET' })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null
      throw error
    }
    const body: unknown = await response.json()
    if (!isCurrentUser(body)) {
      throw new ApiError('Unexpected response from the server.', response.status)
    }
    return { email: body.email, roles: [...body.roles] }
  },

  /** Sets the session cookie on success (204). */
  async login(request: LoginRequest): Promise<void> {
    await apiRequest(`${BASE_URL}/login`, { method: 'POST', body: jsonBody(request) })
  },

  async logout(): Promise<void> {
    await apiRequest(`${BASE_URL}/logout`, { method: 'POST' })
  },

  async changePassword(request: ChangePasswordRequest): Promise<void> {
    await apiRequest(`${BASE_URL}/change-password`, {
      method: 'POST',
      body: jsonBody(request),
    })
  },
}

export type AuthClient = typeof authClient
