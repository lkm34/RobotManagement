import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/robotsClient'
import { makeRobot } from '../test/fixtures'
import { RobotForm } from './RobotForm'

function field(name: RegExp) {
  return screen.getByLabelText(name) as HTMLInputElement
}

async function submitCreate(values: { name: string; temp: string }) {
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  const user = userEvent.setup()
  render(<RobotForm mode="create" onSubmit={onSubmit} onClose={vi.fn()} />)
  if (values.name) await user.type(field(/^name$/i), values.name)
  if (values.temp) await user.type(field(/operating temperature/i), values.temp)
  await user.click(screen.getByRole('button', { name: 'Add robot' }))
  return onSubmit
}

describe('RobotForm boundaries', () => {
  it('rejects a 1-character name', async () => {
    const onSubmit = await submitCreate({ name: 'R', temp: '10' })
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Name must be between 2 and 100 characters.')).toBeTruthy()
  })

  it('accepts a 2-character name', async () => {
    const onSubmit = await submitCreate({ name: 'R2', temp: '10' })
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: 'R2' }))
  })

  it('accepts a 100-character name and the input caps typing at 100', async () => {
    const onSubmit = await submitCreate({ name: 'n'.repeat(101), temp: '10' })
    expect(field(/^name$/i).value).toHaveLength(100)
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: 'n'.repeat(100) }))
  })

  it('flags a 101-character name that came from the server (edit mode)', async () => {
    const onSubmit = vi.fn()
    render(<RobotForm mode="edit" robot={makeRobot({ name: 'n'.repeat(101) })} onSubmit={onSubmit} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Name must be between 2 and 100 characters.')).toBeTruthy()
  })

  it.each([
    ['-50', -50],
    ['200', 200],
  ])('accepts temperature %s', async (temp, expected) => {
    const onSubmit = await submitCreate({ name: 'Rover', temp })
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ operatingTemperature: expected }))
  })

  it.each(['-51', '201'])('rejects temperature %s', async (temp) => {
    const onSubmit = await submitCreate({ name: 'Rover', temp })
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Operating temperature must be between -50 and 200.')).toBeTruthy()
    expect(field(/operating temperature/i).getAttribute('aria-invalid')).toBe('true')
  })

  it('rejects an empty temperature', async () => {
    const onSubmit = await submitCreate({ name: 'Rover', temp: '' })
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Operating temperature is required.')).toBeTruthy()
  })

  it('does not submit non-numeric temperature text', async () => {
    // A number input drops non-numeric text, so this surfaces as "required".
    const onSubmit = await submitCreate({ name: 'Rover', temp: 'hot' })
    expect(onSubmit).not.toHaveBeenCalled()
    expect(field(/operating temperature/i).getAttribute('aria-invalid')).toBe('true')
  })

  it('sends 0 (not empty/false) for a zero temperature', async () => {
    const onSubmit = await submitCreate({ name: 'Rover', temp: '0' })
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ operatingTemperature: 0 }))
  })

  it('edit mode prefills a 0 temperature as "0", not blank', () => {
    render(<RobotForm mode="edit" robot={makeRobot({ operatingTemperature: 0 })} onSubmit={vi.fn()} onClose={vi.fn()} />)
    expect(field(/operating temperature/i).value).toBe('0')
  })

  it('fixing a field clears its client error on the next submit', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const user = userEvent.setup()
    render(<RobotForm mode="create" onSubmit={onSubmit} onClose={vi.fn()} />)
    await user.type(field(/^name$/i), 'R')
    await user.type(field(/operating temperature/i), '1')
    await user.click(screen.getByRole('button', { name: 'Add robot' }))
    expect(screen.getByText('Name must be between 2 and 100 characters.')).toBeTruthy()

    await user.type(field(/^name$/i), '2')
    await user.click(screen.getByRole('button', { name: 'Add robot' }))
    expect(screen.queryByText('Name must be between 2 and 100 characters.')).toBeNull()
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('disables both buttons and shows Saving… while submitting', async () => {
    let finish!: () => void
    const onSubmit = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    const user = userEvent.setup()
    render(<RobotForm mode="edit" robot={makeRobot()} onSubmit={onSubmit} onClose={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    const saving = screen.getByRole('button', { name: 'Saving…' }) as HTMLButtonElement
    expect(saving.disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true)

    await user.click(saving)
    expect(onSubmit).toHaveBeenCalledTimes(1)
    finish()
  })

  it('shows a server isOnline error in the top alert, since the form has no Online field', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValue(new ApiError('Bad JSON.', 400, { isOnline: ['The value is not a boolean.'] }))
    render(<RobotForm mode="edit" robot={makeRobot()} onSubmit={onSubmit} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(screen.queryByLabelText(/^online$/i)).toBeNull()
    expect(screen.getByRole('alert').textContent).toBe('Bad JSON. The value is not a boolean.')
  })

  it('Escape (native cancel) is blocked while submitting, so the dialog and its result are kept', async () => {
    let fail!: (error: unknown) => void
    const onSubmit = vi.fn(() => new Promise<void>((_, reject) => (fail = reject)))
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<RobotForm mode="edit" robot={makeRobot()} onSubmit={onSubmit} onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    const dialog = screen.getByRole('dialog') as HTMLDialogElement
    const cancel = new Event('cancel', { cancelable: true })
    dialog.dispatchEvent(cancel)
    expect(cancel.defaultPrevented).toBe(true)

    await act(async () => fail(new ApiError('Server error', 500)))
    expect(onClose).not.toHaveBeenCalled()
    expect(dialog.open).toBe(true)
    expect(screen.getByRole('alert').textContent).toBe('Server error')

    // Once idle again, Escape is allowed.
    const later = new Event('cancel', { cancelable: true })
    dialog.dispatchEvent(later)
    expect(later.defaultPrevented).toBe(false)
  })

  it('shows a generic message for a non-ApiError failure', async () => {
    const onSubmit = vi.fn().mockRejectedValue('boom')
    render(<RobotForm mode="edit" robot={makeRobot()} onSubmit={onSubmit} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByRole('alert').textContent).toBe('Something went wrong. Please try again.')
  })
})
