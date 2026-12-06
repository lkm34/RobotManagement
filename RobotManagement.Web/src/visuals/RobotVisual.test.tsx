import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { RobotModelType } from '../api/types'
import { RobotVisual } from './RobotVisual'

function svgIn(container: HTMLElement) {
  return container.querySelector('svg')!
}

describe('RobotVisual', () => {
  it.each<RobotModelType>(['A', 'B', 'C'])('renders the decorative model %s visual with the online class', (type) => {
    const { container } = render(<RobotVisual modelType={type} online />)
    const svg = svgIn(container)
    expect(svg.getAttribute('data-model')).toBe(type)
    expect(svg.getAttribute('class')).toContain('is-online')
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.getAttribute('role')).toBeNull()
    expect(svg.getAttribute('aria-label')).toBeNull()
  })

  it('renders the offline state with the offline class and size', () => {
    const { container } = render(<RobotVisual modelType="B" online={false} size={64} />)
    const svg = svgIn(container)
    expect(svg.getAttribute('class')).toContain('is-offline')
    expect(svg.getAttribute('width')).toBe('64')
  })

  it('falls back to the model A visual for an unknown type', () => {
    const { container } = render(<RobotVisual modelType={'Z' as RobotModelType} online />)
    expect(svgIn(container).getAttribute('data-model')).toBe('A')
  })
})
