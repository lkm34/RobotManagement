import type { Robot } from '../api/types'

export function makeRobot(overrides: Partial<Robot> = {}): Robot {
  return {
    id: 1,
    name: 'Rover One',
    model: 'RX-100',
    modelType: 'A',
    isOnline: true,
    operatingTemperature: 42,
    ...overrides,
  }
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}
