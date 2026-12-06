import { describe, expect, it } from 'vitest'
import { statusStyle } from './statusStyle'

describe('statusStyle', () => {
  it('maps online to is-online / Online', () => {
    expect(statusStyle(true)).toEqual({ className: 'is-online', label: 'Online' })
  })

  it('maps offline to is-offline / Offline', () => {
    expect(statusStyle(false)).toEqual({ className: 'is-offline', label: 'Offline' })
  })
})
