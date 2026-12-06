import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { Robot } from './api/types'
import { createFakeApi, DEFAULT_CREDENTIALS, deferred, type FakeApiOptions } from './test/fakeApi'
import { makeRobot } from './test/fixtures'

const rover = makeRobot({ id: 1, name: 'Rover', modelType: 'A', isOnline: true, operatingTemperature: 20 })
const walker = makeRobot({ id: 2, name: 'Walker', modelType: 'B', isOnline: false, operatingTemperature: 30 })
const NEW_PASSWORD = 'a-brand-new-password'

let api: ReturnType<typeof createFakeApi>

function setup(options: FakeApiOptions = {}, initial: Robot[] = [rover, walker]) {
  api = createFakeApi(initial, options)
  vi.stubGlobal('fetch', vi.fn(api.fetch))
  render(<App />)
}

beforeEach(() => {
  vi.unstubAllGlobals()
})

const findCard = (name: string) => screen.findByRole('article', { name })
const findLoginHeading = () => screen.findByRole('heading', { name: 'Sign in' })
const emailInput = () => screen.getByLabelText('Email') as HTMLInputElement
const passwordInput = () => screen.getByLabelText('Password') as HTMLInputElement
const signInButton = () => screen.getByRole('button', { name: /^sign(ing)? in/i }) as HTMLButtonElement

async function signIn(email: string = DEFAULT_CREDENTIALS.email, password: string = DEFAULT_CREDENTIALS.password) {
  const user = userEvent.setup()
  await user.clear(emailInput())
  await user.type(emailInput(), email)
  await user.clear(passwordInput())
  await user.type(passwordInput(), password)
  await user.click(signInButton())
}

describe('App authentication', () => {
  it('shows a loading state while checking, then the dashboard with the user email when signed in', async () => {
    setup()
    expect(screen.getByRole('status').textContent).toContain('Loading')
    expect(api.robotsCalls).toHaveLength(0)

    expect(await findCard('Rover')).toBeTruthy()
    const header = screen.getByRole('banner')
    expect(within(header).getByText(DEFAULT_CREDENTIALS.email)).toBeTruthy()
    expect(within(header).getByRole('button', { name: 'Change password' })).toBeTruthy()
    expect(within(header).getByRole('button', { name: 'Sign out' })).toBeTruthy()
    expect(screen.queryByLabelText('Password')).toBeNull()
  })

  it('unauthenticated: shows only the login form and makes no /api/robots request', async () => {
    setup({ signedIn: false })
    expect(await findLoginHeading()).toBeTruthy()
    expect(document.activeElement).toBe(emailInput())

    // Give any stray effects a chance to fire.
    await new Promise((r) => setTimeout(r, 0))
    expect(api.robotsCalls).toHaveLength(0)
    expect(screen.queryByRole('region', { name: 'Fleet summary' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
  })

  it('signing in loads and shows the robots', async () => {
    setup({ signedIn: false })
    await findLoginHeading()

    await signIn()

    expect(await findCard('Rover')).toBeTruthy()
    expect(api.callsTo('POST', '/api/auth/login')[0].body).toEqual({
      email: DEFAULT_CREDENTIALS.email,
      password: DEFAULT_CREDENTIALS.password,
    })
    expect(api.callsTo('GET', '/api/robots')).toHaveLength(1)
    expect(screen.queryByRole('heading', { name: 'Sign in' })).toBeNull()
  })

  it('wrong credentials: alert, password cleared, still on login, no robots request', async () => {
    setup({ signedIn: false })
    await findLoginHeading()

    await signIn(DEFAULT_CREDENTIALS.email, 'not-the-password')

    expect((await screen.findByRole('alert')).textContent).toBe('Invalid email or password.')
    expect(passwordInput().value).toBe('')
    expect(emailInput().value).toBe(DEFAULT_CREDENTIALS.email)
    expect(api.robotsCalls).toHaveLength(0)
  })

  it('rate limited: shows the 429 message', async () => {
    setup({ signedIn: false })
    await findLoginHeading()
    api.rateLimitOnce('POST', '/api/auth/login')

    await signIn()

    expect((await screen.findByRole('alert')).textContent).toBe('Too many attempts. Try again in a minute.')
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('does not double submit while the login is in flight', async () => {
    setup({ signedIn: false })
    await findLoginHeading()
    const gate = deferred<Response>()
    api.respondOnce('POST', '/api/auth/login', () => gate.promise)

    await signIn()
    expect(signInButton().disabled).toBe(true)
    await userEvent.type(passwordInput(), '{Enter}')
    await userEvent.click(signInButton())
    expect(api.callsTo('POST', '/api/auth/login')).toHaveLength(1)

    gate.resolve(new Response(null, { status: 204 }))
    // The scripted 204 did not set the fake session, so the follow-up me() is 401.
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(api.callsTo('POST', '/api/auth/login')).toHaveLength(1)
  })

  it('custom credentials are honoured', async () => {
    setup({ signedIn: false, credentials: { email: 'ops@example.com', password: 'ops-password-123' } })
    await findLoginHeading()

    await signIn('ops@example.com', 'ops-password-123')
    expect(await findCard('Rover')).toBeTruthy()
    expect(within(screen.getByRole('banner')).getByText('ops@example.com')).toBeTruthy()
  })

  it('signing out returns to the login form', async () => {
    setup()
    await findCard('Rover')

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(await findLoginHeading()).toBeTruthy()
    expect(api.callsTo('POST', '/api/auth/logout')).toHaveLength(1)
    expect(api.signedIn).toBe(false)
    expect(screen.queryByRole('article')).toBeNull()
    // A normal sign-out shows no "session expired" notice.
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('a failed sign-out keeps the dashboard and shows an error', async () => {
    setup()
    await findCard('Rover')
    api.respondOnce('POST', '/api/auth/logout', () => Promise.reject(new TypeError('Failed to fetch')))

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect((await screen.findByRole('alert')).textContent).toContain('Could not sign out')
    expect(screen.getByRole('article', { name: 'Rover' })).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Sign out' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('a 401 on a status toggle mid-session returns to the login form with a notice', async () => {
    setup()
    await findCard('Rover')
    api.expireSession()

    await userEvent.click(screen.getByRole('switch', { name: 'Online status for Rover' }))

    expect(await findLoginHeading()).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Your session has expired. Please sign in again.')
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('a 401 on save mid-session returns to the login form; signing in again shows the dashboard', async () => {
    setup()
    await findCard('Rover')
    api.expireSession()

    await userEvent.click(screen.getByRole('button', { name: 'Edit Rover' }))
    const form = screen.getByRole('dialog', { name: 'Edit Rover' })
    await userEvent.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(await findLoginHeading()).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()

    await signIn()
    expect(await findCard('Rover')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a 401 on the first robots load returns to the login form', async () => {
    setup()
    api.respondOnce('GET', '/api/robots', () => new Response(null, { status: 401 }))

    expect(await findLoginHeading()).toBeTruthy()
  })
})

describe('App change password', () => {
  async function openDialog() {
    await userEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Change password' }))
    return screen.getByRole('dialog', { name: 'Change password' })
  }

  async function fillDialog(dialog: HTMLElement, current: string, next: string, confirm = next) {
    const user = userEvent.setup()
    await user.type(within(dialog).getByLabelText('Current password'), current)
    await user.type(within(dialog).getByLabelText('New password'), next)
    await user.type(within(dialog).getByLabelText('Confirm new password'), confirm)
    await user.click(within(dialog).getByRole('button', { name: 'Change password' }))
  }

  it('success closes the dialog, confirms, and the new password works', async () => {
    setup()
    await findCard('Rover')

    const dialog = await openDialog()
    await fillDialog(dialog, DEFAULT_CREDENTIALS.password, NEW_PASSWORD)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('Password changed.').closest('[role="status"]')).toBeTruthy()
    expect(api.callsTo('POST', '/api/auth/change-password')[0].body).toEqual({
      currentPassword: DEFAULT_CREDENTIALS.password,
      newPassword: NEW_PASSWORD,
    })
    expect(api.password).toBe(NEW_PASSWORD)
    // Still signed in.
    expect(screen.getByRole('article', { name: 'Rover' })).toBeTruthy()
  })

  it('server-side 400 shows the error on the current password field and keeps the dialog open', async () => {
    setup()
    await findCard('Rover')

    const dialog = await openDialog()
    await fillDialog(dialog, 'wrong-current-password', NEW_PASSWORD)

    expect(await within(dialog).findByText('Incorrect password.')).toBeTruthy()
    expect(within(dialog).getByLabelText('Current password').getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByRole('dialog', { name: 'Change password' })).toBeTruthy()
    expect(api.password).toBe(DEFAULT_CREDENTIALS.password)
  })

  it('server-side 400 on the new password maps to the new password field', async () => {
    setup()
    await findCard('Rover')
    api.respondOnce('POST', '/api/auth/change-password', () =>
      new Response(
        JSON.stringify({
          title: 'One or more validation errors occurred.',
          status: 400,
          errors: { NewPassword: ['Passwords must have at least one digit.'] },
        }),
        { status: 400, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    )

    const dialog = await openDialog()
    await fillDialog(dialog, DEFAULT_CREDENTIALS.password, NEW_PASSWORD)

    expect(await within(dialog).findByText('Passwords must have at least one digit.')).toBeTruthy()
    expect(within(dialog).getByLabelText('New password').getAttribute('aria-invalid')).toBe('true')
  })

  it('a 401 while changing the password returns to the login form', async () => {
    setup()
    await findCard('Rover')
    api.expireSession()

    const dialog = await openDialog()
    await fillDialog(dialog, DEFAULT_CREDENTIALS.password, NEW_PASSWORD)

    expect(await findLoginHeading()).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
