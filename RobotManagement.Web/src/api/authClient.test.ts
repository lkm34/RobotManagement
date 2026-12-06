import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse } from '../test/fixtures'
import { authClient } from './authClient'
import { ApiError, setUnauthorizedHandler } from './robotsClient'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  setUnauthorizedHandler(null)
})

function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1)!
  return { url, init: init ?? {}, body: init?.body ? JSON.parse(String(init.body)) : undefined }
}

const noContent = () => new Response(null, { status: 204 })

describe('authClient', () => {
  it('me GETs /api/auth/me and returns the user', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ email: 'a@b.c', roles: ['Admin'] }))

    await expect(authClient.me()).resolves.toEqual({ email: 'a@b.c', roles: ['Admin'] })
    const { url, init } = lastCall()
    expect(url).toBe('/api/auth/me')
    expect(init.method).toBe('GET')
    expect(init.credentials).toBe('same-origin')
  })

  it('me resolves null on 401 (no session)', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))
    await expect(authClient.me()).resolves.toBeNull()
  })

  it('me rejects with ApiError on a server error', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ title: 'Server error', status: 500 }, 500))
    const error = await authClient.me().catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(500)
  })

  it('me rejects when the body is not a user', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ unexpected: true }))
    const error = await authClient.me().catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
  })

  it('login POSTs { email, password } as JSON', async () => {
    fetchMock.mockResolvedValue(noContent())

    await authClient.login({ email: 'a@b.c', password: 'secret' })
    const { url, init, body } = lastCall()
    expect(url).toBe('/api/auth/login')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json')
    expect(body).toEqual({ email: 'a@b.c', password: 'secret' })
  })

  it('login 401 rejects with the ProblemDetails title and does not call the unauthorized handler', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockResolvedValue(jsonResponse({ title: 'Invalid email or password.', status: 401 }, 401))

    const error = await authClient.login({ email: 'a@b.c', password: 'x' }).catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(401)
    expect(error.message).toBe('Invalid email or password.')
    expect(handler).not.toHaveBeenCalled()
  })

  it('login 429 rejects with status 429', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 429 }))
    const error = await authClient.login({ email: 'a@b.c', password: 'x' }).catch((e) => e)
    expect(error.status).toBe(429)
  })

  it('logout POSTs /api/auth/logout without a body', async () => {
    fetchMock.mockResolvedValue(noContent())

    await authClient.logout()
    const { url, init } = lastCall()
    expect(url).toBe('/api/auth/logout')
    expect(init.method).toBe('POST')
    expect(init.body).toBeUndefined()
  })

  it('changePassword POSTs { currentPassword, newPassword }', async () => {
    fetchMock.mockResolvedValue(noContent())

    await authClient.changePassword({ currentPassword: 'old', newPassword: 'a-new-long-password' })
    const { url, init, body } = lastCall()
    expect(url).toBe('/api/auth/change-password')
    expect(init.method).toBe('POST')
    expect(body).toEqual({ currentPassword: 'old', newPassword: 'a-new-long-password' })
  })

  it('changePassword 400 maps PascalCase error keys to camelCase field errors', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          title: 'One or more validation errors occurred.',
          status: 400,
          errors: { CurrentPassword: ['Incorrect password.'], NewPassword: ['Too short.'] },
        },
        400,
      ),
    )

    const error = await authClient
      .changePassword({ currentPassword: 'x', newPassword: 'y' })
      .catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.fieldErrors).toEqual({ currentPassword: ['Incorrect password.'], newPassword: ['Too short.'] })
  })

  it('rejects with status 0 on a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const error = await authClient.me().catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(0)
  })
})
