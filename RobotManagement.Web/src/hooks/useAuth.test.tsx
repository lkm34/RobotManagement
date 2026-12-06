import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AuthClient } from '../api/authClient'
import { ApiError, robotsClient } from '../api/robotsClient'
import { deferred } from '../test/fakeApi'
import { SESSION_EXPIRED_NOTICE, useAuth } from './useAuth'

const user = { email: 'admin@example.com', roles: ['Admin'] }

function mockClient(overrides: Partial<AuthClient> = {}): AuthClient {
  return {
    me: vi.fn().mockResolvedValue(user),
    login: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    changePassword: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  }
}

async function renderSignedIn(client: AuthClient) {
  const hook = renderHook(() => useAuth(client))
  await waitFor(() => expect(hook.result.current.auth.status).toBe('signedIn'))
  return hook
}

describe('useAuth', () => {
  it('starts checking, then signedIn with the user from me()', async () => {
    const gate = deferred<typeof user | null>()
    const client = mockClient({ me: vi.fn(() => gate.promise) })
    const { result } = renderHook(() => useAuth(client))
    expect(result.current.auth).toEqual({ status: 'checking' })

    await act(async () => gate.resolve(user))
    expect(result.current.auth).toEqual({ status: 'signedIn', user })
  })

  it('is signedOut (no notice) when me() returns null', async () => {
    const client = mockClient({ me: vi.fn().mockResolvedValue(null) })
    const { result } = renderHook(() => useAuth(client))
    await waitFor(() => expect(result.current.auth).toEqual({ status: 'signedOut' }))
  })

  it('is signedOut with a notice when the session check fails', async () => {
    const client = mockClient({ me: vi.fn().mockRejectedValue(new ApiError('Server down', 503)) })
    const { result } = renderHook(() => useAuth(client))
    await waitFor(() => expect(result.current.auth.status).toBe('signedOut'))
    const auth = result.current.auth as { notice?: string }
    expect(auth.notice).toContain('Server down')
  })

  it('login calls the client, then me(), and signs in', async () => {
    const me = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(user)
    const client = mockClient({ me })
    const { result } = renderHook(() => useAuth(client))
    await waitFor(() => expect(result.current.auth.status).toBe('signedOut'))

    await act(() => result.current.login({ email: user.email, password: 'pw' }))
    expect(client.login).toHaveBeenCalledWith({ email: user.email, password: 'pw' })
    expect(result.current.auth).toEqual({ status: 'signedIn', user })
  })

  it('a failed login rejects and stays signedOut', async () => {
    const client = mockClient({
      me: vi.fn().mockResolvedValue(null),
      login: vi.fn().mockRejectedValue(new ApiError('Invalid email or password.', 401)),
    })
    const { result } = renderHook(() => useAuth(client))
    await waitFor(() => expect(result.current.auth.status).toBe('signedOut'))

    await act(async () => {
      await expect(result.current.login({ email: 'x@y.z', password: 'bad' })).rejects.toBeInstanceOf(ApiError)
    })
    expect(result.current.auth.status).toBe('signedOut')
  })

  it('login rejects if the session is not kept after a 204', async () => {
    const client = mockClient({ me: vi.fn().mockResolvedValue(null) })
    const { result } = renderHook(() => useAuth(client))
    await waitFor(() => expect(result.current.auth.status).toBe('signedOut'))

    await act(async () => {
      await expect(result.current.login({ email: 'x@y.z', password: 'pw' })).rejects.toThrow(/cookies/)
    })
    expect(result.current.auth.status).toBe('signedOut')
  })

  it('logout signs out', async () => {
    const client = mockClient()
    const { result } = await renderSignedIn(client)

    await act(() => result.current.logout())
    expect(client.logout).toHaveBeenCalledTimes(1)
    expect(result.current.auth).toEqual({ status: 'signedOut' })
  })

  it('logout treats a 401 as already signed out', async () => {
    const client = mockClient({ logout: vi.fn().mockRejectedValue(new ApiError('Unauthorized', 401)) })
    const { result } = await renderSignedIn(client)

    await act(() => result.current.logout())
    expect(result.current.auth.status).toBe('signedOut')
  })

  it('a failed logout rejects and stays signed in', async () => {
    const client = mockClient({ logout: vi.fn().mockRejectedValue(new ApiError('Unable to reach the server.', 0)) })
    const { result } = await renderSignedIn(client)

    await act(async () => {
      await expect(result.current.logout()).rejects.toBeInstanceOf(ApiError)
    })
    expect(result.current.auth.status).toBe('signedIn')
  })

  it('a 401 from any robots call switches to signedOut with the expired notice', async () => {
    const client = mockClient()
    const { result } = await renderSignedIn(client)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 401 })))

    await act(async () => {
      await robotsClient.getAll().catch(() => {})
    })
    expect(result.current.auth).toEqual({ status: 'signedOut', notice: SESSION_EXPIRED_NOTICE })
  })

  it('stops listening for robots 401s after unmount', async () => {
    const client = mockClient()
    const { result, unmount } = await renderSignedIn(client)
    unmount()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 401 })))

    await robotsClient.getAll().catch(() => {})
    expect(result.current.auth.status).toBe('signedIn')
  })

  it('changePassword passes the request through and stays signed in', async () => {
    const client = mockClient()
    const { result } = await renderSignedIn(client)
    const request = { currentPassword: 'old', newPassword: 'a-new-long-password' }

    await act(() => result.current.changePassword(request))
    expect(client.changePassword).toHaveBeenCalledWith(request)
    expect(result.current.auth.status).toBe('signedIn')
  })

  it('changePassword 400 rejects and stays signed in', async () => {
    const client = mockClient({ changePassword: vi.fn().mockRejectedValue(new ApiError('Invalid', 400)) })
    const { result } = await renderSignedIn(client)

    await act(async () => {
      await expect(result.current.changePassword({ currentPassword: 'a', newPassword: 'b' })).rejects.toBeInstanceOf(
        ApiError,
      )
    })
    expect(result.current.auth.status).toBe('signedIn')
  })

  it('changePassword 401 rejects and signs out', async () => {
    const client = mockClient({ changePassword: vi.fn().mockRejectedValue(new ApiError('Unauthorized', 401)) })
    const { result } = await renderSignedIn(client)

    await act(async () => {
      await expect(result.current.changePassword({ currentPassword: 'a', newPassword: 'b' })).rejects.toBeInstanceOf(
        ApiError,
      )
    })
    expect(result.current.auth).toEqual({ status: 'signedOut', notice: SESSION_EXPIRED_NOTICE })
  })
})
