import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { jsonResponse, makeRobot } from '../test/fixtures'
import { ApiError, normalizeFieldErrors, robotsClient, setUnauthorizedHandler } from './robotsClient'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

function lastCall() {
  const [url, init] = fetchMock.mock.calls.at(-1)!
  return { url, init: init ?? {}, body: init?.body ? JSON.parse(String(init.body)) : undefined }
}

describe('robotsClient', () => {
  it('getAll sends GET /api/robots and returns robots', async () => {
    const robots = [makeRobot(), makeRobot({ id: 2, modelType: 'C' })]
    fetchMock.mockResolvedValue(jsonResponse(robots))

    await expect(robotsClient.getAll()).resolves.toEqual(robots)
    const { url, init } = lastCall()
    expect(url).toBe('/api/robots')
    expect(init.method).toBe('GET')
  })

  it('create POSTs the body as JSON and returns the created robot', async () => {
    const created = makeRobot({ id: 7 })
    fetchMock.mockResolvedValue(jsonResponse(created, 201))

    const input = { name: 'Rover One', model: 'RX-100', operatingTemperature: 42, modelType: 'A' as const }
    await expect(robotsClient.create(input)).resolves.toEqual(created)
    const { url, init, body } = lastCall()
    expect(url).toBe('/api/robots')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json')
    expect(body).toEqual(input)
  })

  it('update PUTs name, model, modelType and operatingTemperature (no isOnline) to /api/robots/{id}', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    const input = { name: 'B', model: 'M', modelType: 'B' as const, operatingTemperature: -5 }

    await robotsClient.update(3, input)
    const { url, init, body } = lastCall()
    expect(url).toBe('/api/robots/3')
    expect(init.method).toBe('PUT')
    expect(body).toEqual(input)
    expect(body).not.toHaveProperty('isOnline')
  })

  it('setStatus PATCHes { isOnline } to /api/robots/{id}/status', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

    await robotsClient.setStatus(4, true)
    const { url, init, body } = lastCall()
    expect(url).toBe('/api/robots/4/status')
    expect(init.method).toBe('PATCH')
    expect(body).toEqual({ isOnline: true })
  })

  it('remove sends DELETE /api/robots/{id}', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))

    await robotsClient.remove(9)
    const { url, init } = lastCall()
    expect(url).toBe('/api/robots/9')
    expect(init.method).toBe('DELETE')
  })

  it('parses ProblemDetails into an ApiError with camelCase field errors', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          title: 'One or more validation errors occurred.',
          status: 400,
          errors: { Name: ['Name is too short.'], OperatingTemperature: ['Out of range.'] },
        },
        400,
      ),
    )

    const error = await robotsClient.create({ name: 'x', model: 'm', operatingTemperature: 0 }).catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(400)
    expect(error.message).toBe('One or more validation errors occurred.')
    expect(error.fieldErrors).toEqual({
      name: ['Name is too short.'],
      operatingTemperature: ['Out of range.'],
    })
  })

  it('prefers ProblemDetails detail over title for the error message', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ title: 'Not Found', status: 404, detail: 'Robot 5 was not found.' }, 404),
    )

    const error = await robotsClient.remove(5).catch((e) => e)
    expect(error.message).toBe('Robot 5 was not found.')
  })

  it('throws ApiError with the status for a 404 with an empty body', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 404 }))

    const error = await robotsClient.remove(1).catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(404)
    expect(error.fieldErrors).toEqual({})
  })

  it('throws ApiError with status 0 on network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const error = await robotsClient.getAll().catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(0)
  })
})

describe('unauthorized handler', () => {
  afterEach(() => {
    setUnauthorizedHandler(null)
  })

  it('a 401 from any robots call invokes the handler and still rejects with ApiError', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))

    const calls = [
      robotsClient.getAll(),
      robotsClient.create({ name: 'n', model: 'm', operatingTemperature: 0 }),
      robotsClient.update(1, { name: 'n', model: 'm', modelType: 'A', operatingTemperature: 0 }),
      robotsClient.setStatus(1, true),
      robotsClient.remove(1),
    ]
    for (const call of calls) {
      const error = await call.catch((e) => e)
      expect(error).toBeInstanceOf(ApiError)
      expect(error.status).toBe(401)
    }
    expect(handler).toHaveBeenCalledTimes(5)
  })

  it('other errors do not invoke the handler', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }))
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }))
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await robotsClient.getAll().catch(() => {})
    await robotsClient.getAll().catch(() => {})
    await robotsClient.getAll().catch(() => {})
    expect(handler).not.toHaveBeenCalled()
  })

  it('the returned function unregisters the handler, but not a newer one', async () => {
    const first = vi.fn()
    const second = vi.fn()
    const unregisterFirst = setUnauthorizedHandler(first)
    setUnauthorizedHandler(second)
    unregisterFirst()
    fetchMock.mockResolvedValue(new Response(null, { status: 401 }))

    await robotsClient.getAll().catch(() => {})
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)

    setUnauthorizedHandler(null)
    await robotsClient.getAll().catch(() => {})
    expect(second).toHaveBeenCalledTimes(1)
  })
})

describe('normalizeFieldErrors', () => {
  it('lower-cases the first letter and strips JSON path prefixes', () => {
    expect(
      normalizeFieldErrors({ ModelType: ['bad'], '$.isOnline': ['bad json'], name: ['dup'] }),
    ).toEqual({ modelType: ['bad'], isOnline: ['bad json'], name: ['dup'] })
  })
})
