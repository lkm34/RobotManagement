import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/robotsClient'
import type { RobotModelType } from '../api/types'
import { makeRobot } from '../test/fixtures'
import { RobotForm } from './RobotForm'

function field(name: RegExp) {
  return screen.getByLabelText(name) as HTMLInputElement
}

describe('RobotForm', () => {
  it('shows client validation errors and does not submit invalid input', async () => {
    const onSubmit = vi.fn()
    render(<RobotForm mode="create" onSubmit={onSubmit} onClose={vi.fn()} />)

    await userEvent.type(field(/^name$/i), 'X')
    await userEvent.type(field(/operating temperature/i), '500')
    await userEvent.click(screen.getByRole('button', { name: 'Add robot' }))

    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.getByText('Name must be between 2 and 100 characters.')).toBeTruthy()
    expect(screen.getByText('Operating temperature must be between -50 and 200.')).toBeTruthy()
    expect(field(/^name$/i).getAttribute('aria-invalid')).toBe('true')
    expect(field(/^name$/i).getAttribute('aria-describedby')).toBeTruthy()
  })

  it('submits trimmed, typed values and closes on success', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    render(<RobotForm mode="create" onSubmit={onSubmit} onClose={onClose} />)

    await userEvent.type(field(/^name$/i), '  Walker  ')
    await userEvent.selectOptions(screen.getByLabelText(/^model$/i), 'B')
    await userEvent.type(field(/operating temperature/i), '-12.5')
    expect(screen.queryByLabelText(/^online$/i)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Add robot' }))

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Walker',
      model: 'Model B',
      modelType: 'B',
      operatingTemperature: -12.5,
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('shows server field errors from ProblemDetails and stays open', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValue(
        new ApiError('One or more validation errors occurred.', 400, { name: ['Name already taken.'] }),
      )
    const onClose = vi.fn()
    render(<RobotForm mode="edit" robot={makeRobot()} onSubmit={onSubmit} onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(screen.getByText('Name already taken.')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('One or more validation errors occurred.')
    expect(field(/^name$/i).getAttribute('aria-invalid')).toBe('true')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('edit mode prefills values, has no Online checkbox, and does not submit isOnline', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const robot = makeRobot({ name: 'Arm', model: 'AX', modelType: 'C', isOnline: true, operatingTemperature: 10 })
    render(<RobotForm mode="edit" robot={robot} onSubmit={onSubmit} onClose={vi.fn()} />)

    expect(field(/^name$/i).value).toBe('Arm')
    expect((screen.getByLabelText(/^model$/i) as HTMLSelectElement).value).toBe('C')
    expect(field(/operating temperature/i).value).toBe('10')
    expect(screen.queryByLabelText(/^online$/i)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Arm',
      model: 'Model C',
      modelType: 'C',
      operatingTemperature: 10,
    })
  })

  it('edit mode falls back to Model A for an unknown modelType', () => {
    const robot = makeRobot({ modelType: 'Z' as unknown as RobotModelType })
    render(<RobotForm mode="edit" robot={robot} onSubmit={vi.fn()} onClose={vi.fn()} />)
    expect((screen.getByLabelText(/^model$/i) as HTMLSelectElement).value).toBe('A')
  })

  it('has a Model dropdown (A/B/C) instead of a Model text input, in order Name, Model, Temperature', () => {
    render(<RobotForm mode="create" onSubmit={vi.fn()} onClose={vi.fn()} />)
    const model = screen.getByLabelText(/^model$/i)
    expect(model.tagName).toBe('SELECT')
    expect(screen.queryByLabelText(/^type$/i)).toBeNull()
    expect(screen.queryAllByRole('textbox')).toHaveLength(1)
    expect(Array.from((model as HTMLSelectElement).options).map((o) => [o.value, o.textContent])).toEqual([
      ['A', 'Model A (rover)'],
      ['B', 'Model B (biped)'],
      ['C', 'Model C (arm)'],
    ])
    const labels = Array.from(document.querySelectorAll('form label')).map((l) => l.textContent)
    expect(labels).toEqual(['Name', 'Model', 'Operating temperature (°C)'])
  })

  it('editing a robot with legacy model text saves the derived model name', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    const robot = makeRobot({ name: 'Legacy', model: 'ARSSS-444', modelType: 'A', operatingTemperature: 5 })
    render(<RobotForm mode="edit" robot={robot} onSubmit={onSubmit} onClose={vi.fn()} />)
    expect(screen.queryByDisplayValue('ARSSS-444')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Legacy', model: 'Model A', modelType: 'A', operatingTemperature: 5 })
  })

  it.each(['model', 'modelType'])('shows a server %s error on the Model dropdown, not only in the alert', async (key) => {
    const onSubmit = vi
      .fn()
      .mockRejectedValue(new ApiError('One or more validation errors occurred.', 400, { [key]: ['Bad model.'] }))
    render(<RobotForm mode="edit" robot={makeRobot()} onSubmit={onSubmit} onClose={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    const select = screen.getByLabelText(/^model$/i)
    expect(select.getAttribute('aria-invalid')).toBe('true')
    const describedBy = select.getAttribute('aria-describedby')!
    expect(document.getElementById(describedBy)?.textContent).toBe('Bad model.')
    expect(screen.getByRole('alert').textContent).toBe('One or more validation errors occurred.')
  })
})
