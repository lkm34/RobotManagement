import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/robotsClient'
import { deferred } from '../test/fakeApi'
import { ChangePasswordForm } from './ChangePasswordForm'

const NEW_PASSWORD = 'a-brand-new-password'

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement
const submitButton = () => screen.getByRole('button', { name: /change password|saving/i }) as HTMLButtonElement

async function fill(values: { current?: string; next?: string; confirm?: string }) {
  const user = userEvent.setup()
  if (values.current) await user.type(input('Current password'), values.current)
  if (values.next) await user.type(input('New password'), values.next)
  if (values.confirm) await user.type(input('Confirm new password'), values.confirm)
}

function renderForm(onSubmit = vi.fn().mockResolvedValue(undefined)) {
  const onSuccess = vi.fn()
  const onClose = vi.fn()
  render(<ChangePasswordForm onSubmit={onSubmit} onSuccess={onSuccess} onClose={onClose} />)
  return { onSubmit, onSuccess, onClose }
}

describe('ChangePasswordForm', () => {
  it('renders a labelled dialog with three password fields', () => {
    renderForm()
    const dialog = screen.getByRole('dialog', { name: 'Change password' })
    for (const label of ['Current password', 'New password', 'Confirm new password']) {
      expect(within(dialog).getByLabelText(label).getAttribute('type')).toBe('password')
    }
    expect(input('Current password').autocomplete).toBe('current-password')
    expect(input('New password').autocomplete).toBe('new-password')
    expect(input('New password').getAttribute('aria-describedby')).toBe(
      screen.getByText('At least 12 characters.').id,
    )
  })

  it('validates client-side: required current, new >= 12 chars, confirm matches', async () => {
    const { onSubmit } = renderForm()

    await fill({ next: 'short', confirm: 'different' })
    await userEvent.click(submitButton())

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Enter your current password.')).toBeTruthy()
    expect(screen.getByText('Use at least 12 characters.')).toBeTruthy()
    expect(screen.getByText('Passwords do not match.')).toBeTruthy()
    expect(input('New password').getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(input('Current password'))
  })

  it('accepts exactly 12 characters', async () => {
    const { onSubmit } = renderForm()
    await fill({ current: 'old-password', next: '123456789012', confirm: '123456789012' })
    await userEvent.click(submitButton())
    expect(onSubmit).toHaveBeenCalledWith({ currentPassword: 'old-password', newPassword: '123456789012' })
  })

  it('submits { currentPassword, newPassword } and calls onSuccess', async () => {
    const { onSubmit, onSuccess, onClose } = renderForm()

    await fill({ current: 'old-password', next: NEW_PASSWORD, confirm: NEW_PASSWORD })
    await userEvent.click(submitButton())

    expect(onSubmit).toHaveBeenCalledWith({ currentPassword: 'old-password', newPassword: NEW_PASSWORD })
    expect(onSuccess).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('disables the buttons while saving and ignores a second submit', async () => {
    const gate = deferred<void>()
    const { onSubmit } = renderForm(vi.fn(() => gate.promise))

    await fill({ current: 'old-password', next: NEW_PASSWORD, confirm: NEW_PASSWORD })
    await userEvent.click(submitButton())
    expect(submitButton().disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true)
    await userEvent.type(input('Confirm new password'), '{Enter}')
    expect(onSubmit).toHaveBeenCalledTimes(1)

    gate.resolve()
    await waitFor(() => expect(submitButton().disabled).toBe(false))
  })

  it('maps server 400 errors to the current and new password fields', async () => {
    const { onSuccess } = renderForm(
      vi.fn().mockRejectedValue(
        new ApiError('One or more validation errors occurred.', 400, {
          currentPassword: ['Incorrect password.'],
          newPassword: ['Passwords must have at least one digit.'],
        }),
      ),
    )

    await fill({ current: 'wrong-password', next: NEW_PASSWORD, confirm: NEW_PASSWORD })
    await userEvent.click(submitButton())

    expect(await screen.findByText('Incorrect password.')).toBeTruthy()
    expect(screen.getByText('Passwords must have at least one digit.')).toBeTruthy()
    expect(input('Current password').getAttribute('aria-invalid')).toBe('true')
    expect(input('New password').getAttribute('aria-describedby')).toContain(
      screen.getByText('Passwords must have at least one digit.').id,
    )
    expect(document.activeElement).toBe(input('Current password'))
    expect(onSuccess).not.toHaveBeenCalled()
  })

  it('shows the rate-limit message on 429', async () => {
    renderForm(vi.fn().mockRejectedValue(new ApiError('Too Many Requests', 429)))
    await fill({ current: 'old-password', next: NEW_PASSWORD, confirm: NEW_PASSWORD })
    await userEvent.click(submitButton())

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('Too many attempts. Try again in a minute.')
    expect(document.activeElement).toBe(alert)
  })

  it('shows other errors as an alert', async () => {
    renderForm(vi.fn().mockRejectedValue(new ApiError('Server exploded', 500)))
    await fill({ current: 'old-password', next: NEW_PASSWORD, confirm: NEW_PASSWORD })
    await userEvent.click(submitButton())

    expect((await screen.findByRole('alert')).textContent).toBe('Could not change the password: Server exploded')
  })

  it('Cancel calls onClose', async () => {
    const { onClose } = renderForm()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
  })
})
