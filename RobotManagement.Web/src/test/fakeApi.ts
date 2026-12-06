import type { Robot } from '../api/types'
import { jsonResponse } from './fixtures'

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
 * Stateful in-memory fake of the /api/robots endpoints, installed as `fetch`.
 * Behaves like the real API (201/204/404) and records every call. Use
 * `respondOnce` to script a one-off response (errors, slow requests).
 */
export function createFakeApi(initial: Robot[]) {
  let robots: Robot[] = initial.map((r) => ({ ...r }))
  const calls: RecordedCall[] = []
  const overrides: Override[] = []

  const notFound = () => jsonResponse({ title: 'Not Found', status: 404 }, 404)
  const noContent = () => new Response(null, { status: 204 })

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

    const match = /^\/api\/robots(?:\/(\d+))?(\/status)?$/.exec(url)
    if (!match) return new Response(null, { status: 404 })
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
    callsTo(method: string, url?: string) {
      return calls.filter((c) => c.method === method && (url === undefined || c.url === url))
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
