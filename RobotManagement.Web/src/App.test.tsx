import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { jsonResponse, makeRobot } from './test/fixtures'

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  // App checks the session first; answer it as signed in so the scripted
  // responses below go to the robots calls only.
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    String(input) === '/api/auth/me'
      ? Promise.resolve(jsonResponse({ email: 'admin@example.com', roles: ['Admin'] }))
      : fetchMock(input, init),
  )
})

const robots = [
  makeRobot({ id: 1, name: 'Rover', modelType: 'A', isOnline: true }),
  makeRobot({ id: 2, name: 'Walker', modelType: 'B', isOnline: false }),
]

describe('App', () => {
  it('shows loading, then the robots with summary counts, and filters by status', async () => {
    fetchMock.mockResolvedValue(jsonResponse(robots))
    render(<App />)
    expect(screen.getByRole('status').textContent).toContain('Loading')

    expect(await screen.findByRole('heading', { name: 'Rover' })).toBeTruthy()
    const summary = screen.getByRole('region', { name: 'Fleet summary' })
    expect(within(summary).getByText('Total').nextSibling?.textContent).toBe('2')

    await userEvent.click(screen.getByRole('tab', { name: /offline/i }))
    expect(screen.queryByRole('heading', { name: 'Rover' })).toBeNull()
    expect(screen.getByRole('heading', { name: 'Walker' })).toBeTruthy()
  })

  it('shows an error with Retry that reloads', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }))
    fetchMock.mockResolvedValueOnce(jsonResponse([]))
    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('No robots yet.')).toBeTruthy()
  })

  it('deletes a robot after confirmation', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(robots))
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    render(<App />)

    await userEvent.click(await screen.findByRole('button', { name: 'Delete Rover' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete Rover?' })
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(fetchMock).toHaveBeenLastCalledWith('/api/robots/1', expect.objectContaining({ method: 'DELETE' }))
    expect(screen.queryByRole('heading', { name: 'Rover' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
