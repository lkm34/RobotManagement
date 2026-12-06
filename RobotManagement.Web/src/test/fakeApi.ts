import type { CurrentUser, Robot } from '../api/types'
import { jsonResponse } from './fixtures'

export const DEFAULT_CREDENTIALS = { email: 'admin@example.com', password: 'correct-horse-battery' } as const

export interface FakeApiOptions {
  /** Whether the fake session starts signed in. Default true. */
  signedIn?: boolean
  /** Accepted credentials. Default DEFAULT_CREDENTIALS. */
  credentials?: { email: string; password: string }
  /** Roles returned by /api/auth/me. Default ['Admin']. */
  roles?: string[]
}

/** A (Validation)ProblemDetails response, like ASP.NET Core sends. */
export function problemResponse(status: number, title: string, errors?: Record<string, string[]>): Response {
  return jsonResponse({ title, status, ...(errors ? { errors } : {}) }, status)
}

export interface RecordedCall {
  method: string
  url: string
  body: unknown
}

type Responder = () => Response | Promise<Response>

interface Override {
  method: string
  url: string
  respond: Responder
}

/**
 * Stateful in-memory fake of the /api/robots and /api/auth endpoints, installed
 * as `fetch`. Behaves like the real API (201/204/400/401/404) and records every
 * call. The session starts signed in unless `options.signedIn` is false; robots
 * routes return 401 while signed out. Use `respondOnce` to script a one-off
 * response (errors, 429s, slow requests).
 */
export function createFakeApi(initial: Robot[], options: FakeApiOptions = {}) {
  let robots: Robot[] = initial.map((r) => ({ ...r }))
  const calls: RecordedCall[] = []
  const overrides: Override[] = []
  let signedIn = options.signedIn ?? true
  const credentials = { ...(options.credentials ?? DEFAULT_CREDENTIALS) }
  const user: CurrentUser = { email: credentials.email, roles: [...(options.roles ?? ['Admin'])] }

  const notFound = () => jsonResponse({ title: 'Not Found', status: 404 }, 404)
  const noContent = () => new Response(null, { status: 204 })
  const unauthorized = () => problemResponse(401, 'Unauthorized')

  const handleAuth = (route: string, method: string, body: Record<string, unknown> | undefined): Response => {
    if (route === 'me' && method === 'GET') {
      return signedIn ? jsonResponse({ ...user, roles: [...user.roles] }) : unauthorized()
    }
    if (route === 'login' && method === 'POST') {
      const errors: Record<string, string[]> = {}
      if (!body?.email) errors.Email = ['The Email field is required.']
      if (!body?.password) errors.Password = ['The Password field is required.']
      if (Object.keys(errors).length > 0) {
        return problemResponse(400, 'One or more validation errors occurred.', errors)
      }
      if (
        String(body?.email).toLowerCase() !== credentials.email.toLowerCase() ||
        body?.password !== credentials.password
      ) {
        return problemResponse(401, 'Invalid email or password.')
      }
      signedIn = true
      return noContent()
    }
    if (route === 'logout' && method === 'POST') {
      signedIn = false
      return noContent()
    }
    if (route === 'change-password' && method === 'POST') {
      if (!signedIn) return unauthorized()
      const errors: Record<string, string[]> = {}
      if (body?.currentPassword !== credentials.password) errors.CurrentPassword = ['Incorrect password.']
      if (String(body?.newPassword ?? '').length < 12) {
        errors.NewPassword = ['Passwords must be at least 12 characters.']
      }
      if (Object.keys(errors).length > 0) {
        return problemResponse(400, 'One or more validation errors occurred.', errors)
      }
      credentials.password = String(body?.newPassword)
      return noContent()
    }
    return new Response(null, { status: 404 })
  }

  const fetchImpl = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method, url, body })

    const overrideIndex = overrides.findIndex((o) => o.method === method && o.url === url)
    if (overrideIndex >= 0) {
      const [override] = overrides.splice(overrideIndex, 1)
      return override.respond()
    }

    const authMatch = /^\/api\/auth\/([a-z-]+)$/.exec(url)
    if (authMatch) return handleAuth(authMatch[1], method, body)

    const match = /^\/api\/robots(?:\/(\d+))?(\/status)?$/.exec(url)
    if (!match) return new Response(null, { status: 404 })
    if (!signedIn) return unauthorized()
    const id = match[1] ? Number(match[1]) : undefined
    const index = id === undefined ? -1 : robots.findIndex((r) => r.id === id)

    if (id === undefined && method === 'GET') return jsonResponse(robots.map((r) => ({ ...r })))
    if (id === undefined && method === 'POST') {
      const created: Robot = {
        id: robots.reduce((max, r) => Math.max(max, r.id), 0) + 1,
        isOnline: false,
        modelType: 'A',
        ...body,
      }
      robots = [...robots, created]
      return jsonResponse(created, 201)
    }
    if (index < 0) return notFound()
    if (match[2] && method === 'PATCH') {
      robots[index] = { ...robots[index], isOnline: body.isOnline }
      return noContent()
    }
    if (method === 'PUT') {
      // Like the real API, PUT never changes isOnline (only PATCH /status does).
      robots[index] = { ...robots[index], ...body, isOnline: robots[index].isOnline }
      return noContent()
    }
    if (method === 'DELETE') {
      robots = robots.filter((r) => r.id !== id)
      return noContent()
    }
    return new Response(null, { status: 405 })
  }

  return {
    fetch: fetchImpl,
    calls,
    /** Calls with this method to `url`, or to any /api/robots URL when `url` is omitted. */
    callsTo(method: string, url?: string) {
      return calls.filter(
        (c) => c.method === method && (url === undefined ? c.url.startsWith('/api/robots') : c.url === url),
      )
    },
    /** Every call to /api/robots*, any method. */
    get robotsCalls() {
      return calls.filter((c) => c.url.startsWith('/api/robots'))
    },
    get signedIn() {
      return signedIn
    },
    /** The password currently accepted by login (changes after change-password). */
    get password() {
      return credentials.password
    },
    /** Simulates the session expiring server-side (e.g. cookie timeout). */
    expireSession() {
      signedIn = false
    },
    /** Next call to `method url` gets a 429 Too Many Requests. */
    rateLimitOnce(method: string, url: string) {
      overrides.push({ method, url, respond: () => problemResponse(429, 'Too Many Requests') })
    },
    get robots() {
      return robots
    },
    /** Simulates another client changing server state. */
    setRobots(next: Robot[]) {
      robots = next.map((r) => ({ ...r }))
    },
    respondOnce(method: string, url: string, respond: Responder) {
      overrides.push({ method, url, respond })
    },
  }
}

export interface Deferred<T> {
  promise: Promise<T>
  resolve: (value: T) => void
}

export function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((r) => {
    resolve = r
  })
  return { promise, resolve }
}
