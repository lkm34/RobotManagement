import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, robotsClient, type RobotsClient } from '../api/robotsClient'
import type { CreateRobotRequest, Robot, UpdateRobotRequest } from '../api/types'

export type LoadState = 'loading' | 'ready' | 'error'

export interface UseRobotsResult {
  robots: Robot[]
  loadState: LoadState
  /** Error from the last load attempt (shown with a Retry action). */
  loadError: string | null
  /** True while a reload runs on top of already-loaded data. */
  refreshing: boolean
  /** Ids of robots with a status change in flight. */
  pendingIds: ReadonlySet<number>
  reload: () => Promise<void>
  createRobot: (input: CreateRobotRequest) => Promise<void>
  updateRobot: (id: number, input: UpdateRobotRequest) => Promise<void>
  /** Optimistically flips status; rolls back and rethrows on failure. */
  setRobotStatus: (id: number, isOnline: boolean) => Promise<void>
  deleteRobot: (id: number) => Promise<void>
}

function messageOf(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) return error.message
  return 'Something went wrong.'
}

export function useRobots(client: RobotsClient = robotsClient): UseRobotsResult {
  const [robots, setRobots] = useState<Robot[]>([])
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  // Starts true because the initial load begins on mount.
  const [refreshing, setRefreshing] = useState(true)
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(() => new Set())
  const requestId = useRef(0)
  /** Bumped when a toggle/delete starts and ends; GETs spanning a bump are stale. */
  const mutationEpoch = useRef(0)
  /** Last committed list, used to restore a robot's pre-toggle status. */
  const robotsRef = useRef(robots)

  useEffect(() => {
    robotsRef.current = robots
  }, [robots])

  /**
   * Fetches the list. Only the latest request may update state, so a slow
   * response can't overwrite a newer one. A response whose request overlapped
   * a toggle/delete is discarded (it may predate the change), but it still
   * clears `refreshing`.
   */
  const fetchRobots = useCallback(() => {
    const current = ++requestId.current
    const epoch = mutationEpoch.current
    const isLatest = () => current === requestId.current
    return client.getAll().then(
      (data) => {
        if (!isLatest()) return
        if (epoch === mutationEpoch.current) setRobots(data)
        setLoadError(null)
        setLoadState('ready')
        setRefreshing(false)
      },
      (error: unknown) => {
        if (!isLatest()) return
        setLoadError(messageOf(error))
        // Keep showing existing data if a later refresh fails.
        setLoadState((prev) => (prev === 'ready' ? prev : 'error'))
        setRefreshing(false)
      },
    )
  }, [client])

  const reload = useCallback(async () => {
    setRefreshing(true)
    setLoadError(null)
    await fetchRobots()
  }, [fetchRobots])

  useEffect(() => {
    void fetchRobots()
  }, [fetchRobots])

  const createRobot = useCallback(
    async (input: CreateRobotRequest) => {
      await client.create(input)
      await reload()
    },
    [client, reload],
  )

  const updateRobot = useCallback(
    async (id: number, input: UpdateRobotRequest) => {
      await client.update(id, input)
      await reload()
    },
    [client, reload],
  )

  const setRobotStatus = useCallback(
    async (id: number, isOnline: boolean) => {
      const applyStatus = (value: boolean) =>
        setRobots((prev) => prev.map((r) => (r.id === id ? { ...r, isOnline: value } : r)))
      const setPending = (pending: boolean) =>
        setPendingIds((prev) => {
          const next = new Set(prev)
          if (pending) next.add(id)
          else next.delete(id)
          return next
        })

      const previous = robotsRef.current.find((r) => r.id === id)?.isOnline ?? !isOnline
      mutationEpoch.current++
      applyStatus(isOnline)
      setPending(true)
      try {
        await client.setStatus(id, isOnline)
        // Re-apply in case a GET that overlapped the request landed meanwhile.
        applyStatus(isOnline)
      } catch (error) {
        applyStatus(previous)
        throw error
      } finally {
        mutationEpoch.current++
        setPending(false)
      }
    },
    [client],
  )

  const deleteRobot = useCallback(
    async (id: number) => {
      mutationEpoch.current++
      try {
        await client.remove(id)
        setRobots((prev) => prev.filter((r) => r.id !== id))
      } finally {
        mutationEpoch.current++
      }
    },
    [client],
  )

  return {
    robots,
    loadState,
    loadError,
    refreshing,
    pendingIds,
    reload,
    createRobot,
    updateRobot,
    setRobotStatus,
    deleteRobot,
  }
}
