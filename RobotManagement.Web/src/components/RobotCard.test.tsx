import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { makeRobot } from '../test/fixtures'
import { RobotCard } from './RobotCard'

function setup(overrides = {}, pending = false) {
  const robot = makeRobot(overrides)
  const handlers = { onToggleStatus: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() }
  render(<RobotCard robot={robot} pending={pending} {...handlers} />)
  return { robot, ...handlers }
}

describe('RobotCard', () => {
  it('shows name, model (derived from modelType), temperature and an Online badge', () => {
    setup({ name: 'Arm Seven', model: 'AX-7', modelType: 'C', operatingTemperature: 75.5 })
    expect(screen.getByRole('heading', { name: 'Arm Seven' })).toBeTruthy()
    expect(screen.getByText('Model').nextSibling?.textContent).toBe('Model C')
    expect(screen.queryByText('Type')).toBeNull()
    expect(screen.queryByText('AX-7')).toBeNull()
    expect(screen.getByText('75.5 °C')).toBeTruthy()
    expect(screen.getByText('Online')).toBeTruthy()
    expect(screen.getByRole('article').querySelector('svg[data-model="C"]')).toBeTruthy()
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('true')
  })

  it('does not show legacy stored model text', () => {
    setup({ name: 'Old Timer', model: 'ARSSS-444', modelType: 'B' })
    expect(screen.queryByText(/ARSSS-444/)).toBeNull()
    expect(screen.getByText('Model').nextSibling?.textContent).toBe('Model B')
  })

  it('falls back to Model A for an unknown modelType, matching the visual', () => {
    setup({ modelType: 'Z' })
    expect(screen.getByText('Model').nextSibling?.textContent).toBe('Model A')
    expect(screen.getByRole('article').querySelector('svg[data-model="A"]')).toBeTruthy()
  })

  it('shows an Offline badge and offline styling when offline', () => {
    setup({ isOnline: false })
    expect(screen.getByText('Offline')).toBeTruthy()
    expect(screen.queryByText('Online')).toBeNull()
    expect(screen.getByRole('article').className).toContain('is-offline')
    expect(screen.getByRole('switch').getAttribute('aria-checked')).toBe('false')
  })

  it('toggling the switch requests the opposite status', async () => {
    const { robot, onToggleStatus } = setup({ isOnline: true })
    await userEvent.click(screen.getByRole('switch', { name: `Online status for ${robot.name}` }))
    expect(onToggleStatus).toHaveBeenCalledWith(robot, false)
  })

  it('marks the switch aria-disabled (but focusable) and ignores clicks while pending', async () => {
    const { onToggleStatus } = setup({}, true)
    const toggle = screen.getByRole('switch') as HTMLButtonElement
    expect(toggle.getAttribute('aria-disabled')).toBe('true')
    expect(toggle.disabled).toBe(false)
    await userEvent.click(toggle)
    expect(document.activeElement).toBe(toggle)
    expect(onToggleStatus).not.toHaveBeenCalled()
  })

  it('the robot visual is decorative (hidden from assistive tech)', () => {
    setup({ modelType: 'B' })
    const svg = screen.getByRole('article').querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.getAttribute('role')).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('Edit and Delete call their handlers with the robot', async () => {
    const { robot, onEdit, onDelete } = setup()
    await userEvent.click(screen.getByRole('button', { name: `Edit ${robot.name}` }))
    await userEvent.click(screen.getByRole('button', { name: `Delete ${robot.name}` }))
    expect(onEdit).toHaveBeenCalledWith(robot)
    expect(onDelete).toHaveBeenCalledWith(robot)
  })
})
