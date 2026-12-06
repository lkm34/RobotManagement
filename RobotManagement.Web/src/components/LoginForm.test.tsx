import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/robotsClient'
import { deferred } from '../test/fakeApi'
import { LoginForm } from './LoginForm'

const emailInput = () => screen.getByLabelText('Email') as HTMLInputElement
const passwordInput = () => screen.getByLabelText('Password') as HTMLInputElement
const submitButton = () => screen.getByRole('button', { name: /sign/i }) as HTMLButtonElement

async function fillAndSubmit(email = 'admin@example.com', password = 'correct-horse-battery') {
  const user = userEvent.setup()
  if (email) await user.type(emailInput(), email)
  if (password) await user.type(passwordInput(), password)
  await user.click(submitButton())
}

describe('LoginForm', () => {
  it('has labelled email and password fields and focuses email on mount', () => {
    render(<LoginForm onLogin={vi.fn()} />)
    expect(emailInput().type).toBe('email')
    expect(emailInput().autocomplete).toBe('username')
    expect(passwordInput().type).toBe('password')
    expect(passwordInput().autocomplete).toBe('current-password')
    expect(document.activeElement).toBe(emailInput())
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy()
  })

  it('submits the trimmed email and the password', async () => {
    const onLogin = vi.fn().mockResolvedValue(undefined)
    render(<LoginForm onLogin={onLogin} />)

    await fillAndSubmit('  admin@example.com ', 'pw with spaces ')
    expect(onLogin).toHaveBeenCalledWith({ email: 'admin@example.com', password: 'pw with spaces ' })
  })

  it('requires both fields client-side, without calling onLogin, and focuses the first invalid field', async () => {
    const onLogin = vi.fn()
    render(<LoginForm onLogin={onLogin} />)

    await userEvent.click(submitButton())
    expect(onLogin).not.toHaveBeenCalled()
    expect(emailInput().getAttribute('aria-invalid')).toBe('true')
    expect(passwordInput().getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('Enter your email.')).toBeTruthy()
    expect(document.activeElement).toBe(emailInput())
  })

  it('disables submit while in flight and ignores a second submit', async () => {
    const gate = deferred<void>()
    const onLogin = vi.fn(() => gate.promise)
    render(<LoginForm onLogin={onLogin} />)

    await fillAndSubmit()
    expect(submitButton().disabled).toBe(true)
    expect(submitButton().textContent).toBe('Signing in…')
    await userEvent.type(passwordInput(), '{Enter}')
    expect(onLogin).toHaveBeenCalledTimes(1)

    gate.resolve()
    await waitFor(() => expect(submitButton().disabled).toBe(false))
  })

  it('401 shows "Invalid email or password." as an alert, clears the password and focuses it', async () => {
    const onLogin = vi.fn().mockRejectedValue(new ApiError('Invalid email or password.', 401))
    render(<LoginForm onLogin={onLogin} />)

    await fillAndSubmit('admin@example.com', 'wrong-password')
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('Invalid email or password.')
    expect(passwordInput().value).toBe('')
    expect(emailInput().value).toBe('admin@example.com')
    expect(document.activeElement).toBe(passwordInput())
  })

  it('429 shows the rate-limit message and keeps the password', async () => {
    const onLogin = vi.fn().mockRejectedValue(new ApiError('Too Many Requests', 429))
    render(<LoginForm onLogin={onLogin} />)

    await fillAndSubmit()
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('Too many attempts. Try again in a minute.')
    expect(passwordInput().value).toBe('correct-horse-battery')
    expect(document.activeElement).toBe(alert)
  })

  it('400 maps server field errors to the fields and focuses the first invalid one', async () => {
    const onLogin = vi
      .fn()
      .mockRejectedValue(new ApiError('One or more validation errors occurred.', 400, { email: ['Not a valid email.'] }))
    render(<LoginForm onLogin={onLogin} />)

    await fillAndSubmit('not-an-email', 'pw')
    expect(await screen.findByText('Not a valid email.')).toBeTruthy()
    expect(emailInput().getAttribute('aria-invalid')).toBe('true')
    expect(emailInput().getAttribute('aria-describedby')).toBe(screen.getByText('Not a valid email.').id)
    expect(passwordInput().getAttribute('aria-invalid')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.activeElement).toBe(emailInput())
  })

  it('400 without known field errors shows the message as an alert', async () => {
    const onLogin = vi.fn().mockRejectedValue(new ApiError('Bad request.', 400, { other: ['Something else.'] }))
    render(<LoginForm onLogin={onLogin} />)

    await fillAndSubmit()
    expect((await screen.findByRole('alert')).textContent).toBe('Something else.')
  })

  it('other errors show a generic message', async () => {
    const onLogin = vi.fn().mockRejectedValue(new ApiError('Internal Server Error', 500))
    render(<LoginForm onLogin={onLogin} />)

    await fillAndSubmit()
    expect((await screen.findByRole('alert')).textContent).toBe('Sign-in failed. Please try again.')
  })

  it('a network failure shows the connection message', async () => {
    const onLogin = vi.fn().mockRejectedValue(new ApiError('Unable to reach the server. Is the API running?', 0))
    render(<LoginForm onLogin={onLogin} />)

    await fillAndSubmit()
    expect((await screen.findByRole('alert')).textContent).toContain('Unable to reach the server')
  })

  it('shows a notice until the first attempt', async () => {
    const onLogin = vi.fn().mockRejectedValue(new ApiError('Invalid email or password.', 401))
    render(<LoginForm onLogin={onLogin} notice="Your session has expired. Please sign in again." />)
    expect(screen.getByRole('status').textContent).toBe('Your session has expired. Please sign in again.')

    await fillAndSubmit()
    await screen.findByRole('alert')
    expect(screen.queryByRole('status')).toBeNull()
  })
})
