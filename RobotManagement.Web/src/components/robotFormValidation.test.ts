import { describe, expect, it } from 'vitest'
import type { RobotModelType } from '../api/types'
import { mapServerFieldErrors, validateRobotForm, type RobotFormValues } from './robotFormValidation'

function values(overrides: Partial<RobotFormValues> = {}): RobotFormValues {
  return { name: 'Rover', modelType: 'A', operatingTemperature: '20', ...overrides }
}

describe('validateRobotForm', () => {
  it('accepts a valid robot', () => {
    expect(validateRobotForm(values())).toEqual({})
  })

  describe('name', () => {
    it.each([
      ['empty', ''],
      ['whitespace only', '   '],
    ])('is required when %s', (_, name) => {
      expect(validateRobotForm(values({ name })).name).toEqual(['Name is required.'])
    })

    it('rejects 1 character', () => {
      expect(validateRobotForm(values({ name: 'R' })).name).toEqual([
        'Name must be between 2 and 100 characters.',
      ])
    })

    it('rejects 1 character padded with whitespace (length is measured after trim)', () => {
      expect(validateRobotForm(values({ name: '  R  ' })).name).toBeDefined()
    })

    it.each([2, 100])('accepts %i characters', (length) => {
      expect(validateRobotForm(values({ name: 'n'.repeat(length) })).name).toBeUndefined()
    })

    it('rejects 101 characters', () => {
      expect(validateRobotForm(values({ name: 'n'.repeat(101) })).name).toEqual([
        'Name must be between 2 and 100 characters.',
      ])
    })

    it('accepts 100 characters with surrounding whitespace', () => {
      expect(validateRobotForm(values({ name: ` ${'n'.repeat(100)} ` })).name).toBeUndefined()
    })
  })

  describe('modelType', () => {
    it.each<RobotModelType>(['A', 'B', 'C'])('accepts %s', (modelType) => {
      expect(validateRobotForm(values({ modelType })).modelType).toBeUndefined()
    })

    it('rejects an unknown type', () => {
      expect(validateRobotForm(values({ modelType: 'D' as RobotModelType })).modelType).toEqual([
        'Model must be Model A, Model B or Model C.',
      ])
    })
  })

  describe('operatingTemperature', () => {
    it.each(['-50', '200', '0', '-49.9', '199.99', '-0'])('accepts %s', (operatingTemperature) => {
      expect(validateRobotForm(values({ operatingTemperature })).operatingTemperature).toBeUndefined()
    })

    it.each(['-51', '201', '-50.01', '200.01', '1e3'])('rejects out-of-range %s', (operatingTemperature) => {
      expect(validateRobotForm(values({ operatingTemperature })).operatingTemperature).toEqual([
        'Operating temperature must be between -50 and 200.',
      ])
    })

    it.each(['', '   '])('is required when %j', (operatingTemperature) => {
      expect(validateRobotForm(values({ operatingTemperature })).operatingTemperature).toEqual([
        'Operating temperature is required.',
      ])
    })

    it.each(['abc', 'Infinity', '-Infinity', 'NaN', '12abc'])('rejects non-numeric %s', (operatingTemperature) => {
      expect(validateRobotForm(values({ operatingTemperature })).operatingTemperature).toEqual([
        'Operating temperature must be a number.',
      ])
    })
  })

  it('reports every invalid field at once', () => {
    const errors = validateRobotForm(values({ name: '', modelType: 'D' as RobotModelType, operatingTemperature: '' }))
    expect(Object.keys(errors).sort()).toEqual(['modelType', 'name', 'operatingTemperature'])
  })

  it('has no model text rules (model is derived from the dropdown)', () => {
    const errors = validateRobotForm(values())
    expect(errors.model).toBeUndefined()
  })
})

describe('mapServerFieldErrors', () => {
  it('maps both model and modelType server errors to the Model dropdown', () => {
    expect(mapServerFieldErrors({ model: ['Model is required.'], modelType: ['Bad type.'] })).toEqual({
      fieldErrors: { modelType: ['Model is required.', 'Bad type.'] },
      unmatched: [],
    })
  })

  it('keeps known fields and returns unknown keys as unmatched messages', () => {
    expect(
      mapServerFieldErrors({ name: ['Taken.'], operatingTemperature: ['Too hot.'], isOnline: ['Not a boolean.'] }),
    ).toEqual({
      fieldErrors: { name: ['Taken.'], operatingTemperature: ['Too hot.'] },
      unmatched: ['Not a boolean.'],
    })
  })
})
