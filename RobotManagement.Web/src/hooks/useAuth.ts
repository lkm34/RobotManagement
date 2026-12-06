import { useCallback, useEffect, useState } from 'react'
import { authClient, type AuthClient } from '../api/authClient'
import { ApiError, setUnauthorizedHandler } from '../api/robotsClient'
import type { ChangePasswordRequest, CurrentUser, LoginRequest } from '../api/types'

export type AuthState =
  | { status: 'checking' }
  /** `notice` explains why the user is signed out (expired session, failed check). */
  | { status: 'signedOut'; notice?: string }
  | { status: 'signedIn'; user: CurrentUser }

export interface UseAuthResult {
  auth: AuthState
  /** Rejects (ApiError) on failure; the state stays signedOut. */
  login: (request: LoginRequest) => Promise<void>
  /** Rejects on failure and stays signed in, so the user is never misled. */
  logout: () => Promise<void>
  /** Rejects (ApiError) on failure; a 401 also signs the user out. */
  changePassword: (request: ChangePasswordRequest) => Promise<void>
}

export const SESSION_EXPIRED_NOTICE = 'Your session has expired. Please sign in again.'

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.'
}

export function useAuth(client: AuthClient = authClient): UseAuthResult {
  const [auth, setAuth] = useState<AuthState>({ status: 'checking' })

  const expireSession = useCallback(() => {
    setAuth((prev) =>
      prev.status === 'signedIn' ? { status: 'signedOut', notice: SESSION_EXPIRED_NOTICE } : prev,
    )
  }, [])

  useEffect(() => {
    let cancelled = false
    client.me().then(
      (user) => {
        if (cancelled) return
        setAuth(user ? { status: 'signedIn', user } : { status: 'signedOut' })
      },
      (error: unknown) => {
        if (cancelled) return
        setAuth({
          status: 'signedOut',
          notice: `Could not check your session: ${messageOf(error)}`,
        })
      },
    )
    return () => {
      cancelled = true
    }
  }, [client])

  // Any 401 from a robots call means the session is gone: back to sign-in.
  useEffect(() => setUnauthorizedHandler(expireSession), [expireSession])

  const login = useCallback(
    async (request: LoginRequest) => {
      await client.login(request)
      const user = await client.me()
      if (!user) {
        throw new Error('Signed in, but the session was not kept. Check that cookies are allowed.')
      }
      setAuth({ status: 'signedIn', user })
    },
    [client],
  )

  const logout = useCallback(async () => {
    try {
      await client.logout()
    } catch (error) {
      // Already signed out on the server: treat as success.
      if (!(error instanceof ApiError && error.status === 401)) throw error
    }
    setAuth({ status: 'signedOut' })
  }, [client])

  const changePassword = useCallback(
    async (request: ChangePasswordRequest) => {
      try {
        await client.changePassword(request)
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) expireSession()
        throw error
      }
    },
    [client, expireSession],
  )

  return { auth, login, logout, changePassword }
}
