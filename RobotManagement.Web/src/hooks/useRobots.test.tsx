import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError, type RobotsClient } from '../api/robotsClient'
import type { Robot } from '../api/types'
import { deferred } from '../test/fakeApi'
import { makeRobot } from '../test/fixtures'
import { useRobots } from './useRobots'

function mockClient(overrides: Partial<RobotsClient> = {}): RobotsClient {
  return {
    getAll: vi.fn().mockResolvedValue([makeRobot({ id: 1, isOnline: true })]),
    create: vi.fn(),
    update: vi.fn(),
    setStatus: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn(),
    ...overrides,
  }
}

describe('useRobots', () => {
  it('loads robots on mount', async () => {
    const client = mockClient()
    const { result } = renderHook(() => useRobots(client))
    expect(result.current.loadState).toBe('loading')
    await waitFor(() => expect(result.current.loadState).toBe('ready'))
    expect(result.current.robots).toHaveLength(1)
  })

  it('reports a load error', async () => {
    const client = mockClient({ getAll: vi.fn().mockRejectedValue(new ApiError('Boom', 500)) })
    const { result } = renderHook(() => useRobots(client))
    await waitFor(() => expect(result.current.loadState).toBe('error'))
    expect(result.current.loadError).toBe('Boom')
  })

  it('setRobotStatus calls the client and applies the new status', async () => {
    const client = mockClient()
    const { result } = renderHook(() => useRobots(client))
    await waitFor(() => expect(result.current.loadState).toBe('ready'))

    await act(() => result.current.setRobotStatus(1, false))
    expect(client.setStatus).toHaveBeenCalledWith(1, false)
    expect(result.current.robots[0].isOnline).toBe(false)
    expect(result.current.pendingIds.size).toBe(0)
  })

  it('rolls back the optimistic status change on failure', async () => {
    const client = mockClient({ setStatus: vi.fn().mockRejectedValue(new ApiError('Nope', 500)) })
    const { result } = renderHook(() => useRobots(client))
    await waitFor(() => expect(result.current.loadState).toBe('ready'))

    await act(async () => {
      await expect(result.current.setRobotStatus(1, false)).rejects.toThrow('Nope')
    })
    expect(result.current.robots[0].isOnline).toBe(true)
  })

  it('restores the pre-toggle value on failure, not an inversion of the current value', async () => {
    let rejectPatch!: (error: unknown) => void
    const client = mockClient({
      setStatus: vi.fn(() => new Promise<void>((_, reject) => (rejectPatch = reject))),
    })
    const { result } = renderHook(() => useRobots(client))
    await waitFor(() => expect(result.current.loadState).toBe('ready'))

    // Request "online" while the robot is already online (e.g. a stale caller).
    let pending!: Promise<void>
    act(() => {
      pending = result.current.setRobotStatus(1, true)
    })
    await act(async () => {
      rejectPatch(new ApiError('Nope', 500))
      await expect(pending).rejects.toThrow('Nope')
    })
    expect(result.current.robots[0].isOnline).toBe(true)
  })

  describe('a GET in flight across a mutation', () => {
    async function setupWithHeldGet() {
      const held = deferred<Robot[]>()
      const getAll = vi
        .fn<RobotsClient['getAll']>()
        .mockResolvedValueOnce([makeRobot({ id: 1, isOnline: true }), makeRobot({ id: 2, isOnline: false })])
        .mockReturnValueOnce(held.promise)
        .mockResolvedValue([makeRobot({ id: 7 })])
      const setStatus = deferred<void>()
      const remove = deferred<void>()
      const client = mockClient({
        getAll,
        setStatus: vi.fn(() => setStatus.promise),
        remove: vi.fn(() => remove.promise),
      })
      const hook = renderHook(() => useRobots(client))
      await waitFor(() => expect(hook.result.current.loadState).toBe('ready'))

      // Start a refresh and hold its response open.
      let reloading!: Promise<void>
      act(() => {
        reloading = hook.result.current.reload()
      })
      expect(hook.result.current.refreshing).toBe(true)
      return { ...hook, held, setStatus, remove, reloading }
    }

    it('cannot overwrite a toggle that started after it, and still clears refreshing', async () => {
      const { result, held, setStatus, reloading } = await setupWithHeldGet()

      let toggling!: Promise<void>
      act(() => {
        toggling = result.current.setRobotStatus(1, false)
      })
      await act(async () => {
        setStatus.resolve()
        await toggling
      })

      // The stale snapshot still says robot 1 is online.
      await act(async () => {
        held.resolve([makeRobot({ id: 1, isOnline: true }), makeRobot({ id: 2, isOnline: false })])
        await reloading
      })
      expect(result.current.robots.find((r) => r.id === 1)?.isOnline).toBe(false)
      expect(result.current.refreshing).toBe(false)
    })

    it('cannot overwrite a toggle even if it returns while the PATCH is still pending', async () => {
      const { result, held, setStatus, reloading } = await setupWithHeldGet()

      let toggling!: Promise<void>
      act(() => {
        toggling = result.current.setRobotStatus(1, false)
      })
      await act(async () => {
        held.resolve([makeRobot({ id: 1, isOnline: true })])
        await reloading
      })
      expect(result.current.robots.find((r) => r.id === 1)?.isOnline).toBe(false)
      expect(result.current.refreshing).toBe(false)

      await act(async () => {
        setStatus.resolve()
        await toggling
      })
      expect(result.current.robots.find((r) => r.id === 1)?.isOnline).toBe(false)
    })

    it('cannot resurrect a robot deleted after it started, and still clears refreshing', async () => {
      const { result, held, remove, reloading } = await setupWithHeldGet()

      let deleting!: Promise<void>
      act(() => {
        deleting = result.current.deleteRobot(1)
      })
      await act(async () => {
        remove.resolve()
        await deleting
      })
      expect(result.current.robots.map((r) => r.id)).toEqual([2])

      await act(async () => {
        held.resolve([makeRobot({ id: 1 }), makeRobot({ id: 2, isOnline: false })])
        await reloading
      })
      expect(result.current.robots.map((r) => r.id)).toEqual([2])
      expect(result.current.refreshing).toBe(false)
    })

    it('a GET started after the mutation finished is applied normally', async () => {
      const { result, held, setStatus, reloading } = await setupWithHeldGet()
      let toggling!: Promise<void>
      act(() => {
        toggling = result.current.setRobotStatus(2, true)
      })
      await act(async () => {
        setStatus.resolve()
        await toggling
        held.resolve([])
        await reloading
      })

      // The held (stale) response was discarded; a fresh reload is applied.
      expect(result.current.robots.find((r) => r.id === 2)?.isOnline).toBe(true)
      await act(() => result.current.reload())
      expect(result.current.robots.map((r) => r.id)).toEqual([7])
    })
  })
})
