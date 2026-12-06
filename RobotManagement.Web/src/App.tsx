import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import './App.css'
import { ApiError } from './api/robotsClient'
import type { ChangePasswordRequest, CurrentUser, Robot } from './api/types'
import { ChangePasswordForm } from './components/ChangePasswordForm'
import { ConfirmDelete } from './components/ConfirmDelete'
import { FilterTabs, type RobotFilter } from './components/FilterTabs'
import { LoginForm } from './components/LoginForm'
import { RobotForm, type RobotFormSubmit } from './components/RobotForm'
import { RobotGrid } from './components/RobotGrid'
import { SummaryBar } from './components/SummaryBar'
import { useAuth } from './hooks/useAuth'
import { useRobots } from './hooks/useRobots'

type FormState = { mode: 'create' } | { mode: 'edit'; robot: Robot } | null

const PANEL_ID = 'robot-panel'

const APP_TITLE = 'Robot Management'
const CONFIRMATION_MS = 5000

function App() {
  const { auth, login, logout, changePassword } = useAuth()

  if (auth.status === 'checking') {
    return (
      <div className="app">
        <p className="state-message" role="status">
          Loading…
        </p>
      </div>
    )
  }

  if (auth.status === 'signedOut') {
    return (
      <div className="app">
        <header className="app-header">
          <h1>{APP_TITLE}</h1>
        </header>
        <main>
          <LoginForm onLogin={login} notice={auth.notice} />
        </main>
      </div>
    )
  }

  return <SignedInApp user={auth.user} onLogout={logout} onChangePassword={changePassword} />
}

interface SignedInAppProps {
  user: CurrentUser
  onLogout: () => Promise<void>
  onChangePassword: (request: ChangePasswordRequest) => Promise<void>
}

/** Header with account actions plus the dashboard. Unmounts (resetting its state) on sign-out. */
function SignedInApp({ user, onLogout, onChangePassword }: SignedInAppProps) {
  const [changingPassword, setChangingPassword] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const [accountError, setAccountError] = useState<string | null>(null)

  // The confirmation is brief: hide it after a few seconds.
  useEffect(() => {
    if (!confirmation) return
    const timer = setTimeout(() => setConfirmation(null), CONFIRMATION_MS)
    return () => clearTimeout(timer)
  }, [confirmation])

  const handleSignOut = async () => {
    setAccountError(null)
    setSigningOut(true)
    try {
      await onLogout()
    } catch (error) {
      setAccountError(`Could not sign out: ${error instanceof Error ? error.message : 'unknown error'}`)
      setSigningOut(false)
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>{APP_TITLE}</h1>
        <div className="app-account">
          <span className="app-user" title={user.email}>
            <span className="visually-hidden">Signed in as </span>
            {user.email}
          </span>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setConfirmation(null)
              setChangingPassword(true)
            }}
          >
            Change password
          </button>
          <button type="button" className="btn" onClick={() => void handleSignOut()} disabled={signingOut}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </header>
      <Dashboard>
        {confirmation && (
          <div className="banner banner-success" role="status">
            <span>{confirmation}</span>
            <button type="button" className="btn" onClick={() => setConfirmation(null)}>
              Dismiss
            </button>
          </div>
        )}
        {accountError && (
          <div className="banner banner-error" role="alert">
            <span>{accountError}</span>
            <button type="button" className="btn" onClick={() => setAccountError(null)}>
              Dismiss
            </button>
          </div>
        )}
      </Dashboard>
      {changingPassword && (
        <ChangePasswordForm
          onSubmit={onChangePassword}
          onSuccess={() => {
            setChangingPassword(false)
            setConfirmation('Password changed.')
          }}
          onClose={() => setChangingPassword(false)}
        />
      )}
    </div>
  )
}

/**
 * The robots view. Mounted only when signed in, so no robots request is made
 * before sign-in. `children` (account banners) render at the top of <main>.
 */
function Dashboard({ children }: { children?: ReactNode }) {
  const {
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
  } = useRobots()
  const [filter, setFilter] = useState<RobotFilter>('all')
  const [form, setForm] = useState<FormState>(null)
  const [deleteTarget, setDeleteTarget] = useState<Robot | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  /** Where focus goes when a toggled card leaves the filtered view. */
  const focusAfterToggle = useRef<number | 'panel' | null>(null)

  const counts = useMemo(() => {
    const online = robots.filter((r) => r.isOnline).length
    return { all: robots.length, online, offline: robots.length - online }
  }, [robots])

  const visible = useMemo(
    () =>
      filter === 'all' ? robots : robots.filter((r) => r.isOnline === (filter === 'online')),
    [robots, filter],
  )

  // If the toggled card left the view and took focus with it, move focus to the
  // neighbouring card's switch (or the panel) instead of letting it fall to <body>.
  useEffect(() => {
    const target = focusAfterToggle.current
    if (target === null) return
    focusAfterToggle.current = null
    const active = document.activeElement
    if (active && active !== document.body) return
    const element =
      target === 'panel' ? panelRef.current : document.getElementById(`robot-${target}-switch`)
    ;(element ?? panelRef.current)?.focus()
  }, [visible])

  /** A 404 means someone else removed the robot; resync the list. */
  const resyncIfMissing = (error: unknown) => {
    if (error instanceof ApiError && error.status === 404) void reload()
  }

  const handleToggle = async (robot: Robot, next: boolean) => {
    setActionError(null)
    if (filter !== 'all') {
      // The card is about to leave this tab; remember a focus target.
      const index = visible.findIndex((r) => r.id === robot.id)
      const neighbour = visible[index + 1] ?? visible[index - 1]
      focusAfterToggle.current = neighbour ? neighbour.id : 'panel'
    }
    try {
      await setRobotStatus(robot.id, next)
    } catch (error) {
      setActionError(
        `Could not set ${robot.name} ${next ? 'online' : 'offline'}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      )
      resyncIfMissing(error)
    }
  }

  const handleFormSubmit = async (values: RobotFormSubmit) => {
    try {
      if (form?.mode === 'edit') await updateRobot(form.robot.id, values)
      else await createRobot(values)
    } catch (error) {
      resyncIfMissing(error)
      throw error
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    try {
      await deleteRobot(deleteTarget.id)
    } catch (error) {
      resyncIfMissing(error)
      throw error
    }
  }

  let content
  if (loadState === 'loading') {
    content = (
      <p className="state-message" role="status">
        Loading robots…
      </p>
    )
  } else if (loadState === 'error') {
    content = (
      <div className="state-message state-error" role="alert">
        <p>Could not load robots: {loadError}</p>
        <button type="button" className="btn btn-primary" onClick={() => void reload()}>
          Retry
        </button>
      </div>
    )
  } else if (robots.length === 0) {
    content = (
      <div className="state-message">
        <p>No robots yet.</p>
        <button type="button" className="btn btn-primary" onClick={() => setForm({ mode: 'create' })}>
          Add your first robot
        </button>
      </div>
    )
  } else {
    content = (
      <>
        <FilterTabs value={filter} counts={counts} onChange={setFilter} panelId={PANEL_ID} />
        <div
          id={PANEL_ID}
          ref={panelRef}
          role="tabpanel"
          tabIndex={-1}
          aria-labelledby={`filter-tab-${filter}`}
        >
          {visible.length === 0 ? (
            <p className="state-message">No {filter} robots.</p>
          ) : (
            <RobotGrid
              robots={visible}
              pendingIds={pendingIds}
              onToggleStatus={(robot, next) => void handleToggle(robot, next)}
              onEdit={(robot) => setForm({ mode: 'edit', robot })}
              onDelete={setDeleteTarget}
            />
          )}
        </div>
      </>
    )
  }

  return (
    <>
      <main>
        {children}
        <SummaryBar
          total={counts.all}
          online={counts.online}
          offline={counts.offline}
          refreshing={refreshing}
          onRefresh={() => void reload()}
          onAdd={() => setForm({ mode: 'create' })}
        />

        {loadState === 'ready' && loadError && (
          <div className="banner banner-error" role="alert">
            <span>Refresh failed: {loadError}</span>
            <button type="button" className="btn" onClick={() => void reload()}>
              Retry
            </button>
          </div>
        )}
        {actionError && (
          <div className="banner banner-error" role="alert">
            <span>{actionError}</span>
            <button type="button" className="btn" onClick={() => setActionError(null)}>
              Dismiss
            </button>
          </div>
        )}

        {content}
      </main>

      {form && (
        <RobotForm
          key={form.mode === 'edit' ? form.robot.id : 'create'}
          mode={form.mode}
          robot={form.mode === 'edit' ? form.robot : undefined}
          onSubmit={handleFormSubmit}
          onClose={() => setForm(null)}
        />
      )}
      {deleteTarget && (
        <ConfirmDelete
          robot={deleteTarget}
          onConfirm={handleDelete}
          onClose={() => setDeleteTarget(null)}
        />
      )}
    </>
  )
}

export default App
