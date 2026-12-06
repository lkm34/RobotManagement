import { ROBOT_MODEL_TYPES, ROBOT_RULES, type FieldErrors, type RobotModelType } from '../api/types'

export interface RobotFormValues {
  name: string
  /** The selected model; the API's `model` string is derived from it. */
  modelType: RobotModelType
  /** Kept as text so the input can be empty/partial while typing. */
  operatingTemperature: string
}

export type RobotFormField = 'name' | 'modelType' | 'operatingTemperature'

/** Client-side mirror of the API's DataAnnotations rules. */
export function validateRobotForm(values: RobotFormValues): FieldErrors {
  const errors: FieldErrors = {}
  const name = values.name.trim()

  if (!name) errors.name = ['Name is required.']
  else if (name.length < ROBOT_RULES.nameMin || name.length > ROBOT_RULES.nameMax)
    errors.name = [`Name must be between ${ROBOT_RULES.nameMin} and ${ROBOT_RULES.nameMax} characters.`]

  if (!ROBOT_MODEL_TYPES.includes(values.modelType))
    errors.modelType = ['Model must be Model A, Model B or Model C.']

  const tempText = values.operatingTemperature.trim()
  const temp = Number(tempText)
  if (!tempText) errors.operatingTemperature = ['Operating temperature is required.']
  else if (!Number.isFinite(temp)) errors.operatingTemperature = ['Operating temperature must be a number.']
  else if (temp < ROBOT_RULES.tempMin || temp > ROBOT_RULES.tempMax)
    errors.operatingTemperature = [
      `Operating temperature must be between ${ROBOT_RULES.tempMin} and ${ROBOT_RULES.tempMax}.`,
    ]

  return errors
}

/** Server error keys that belong to the Model dropdown. */
const MODEL_ERROR_KEYS = ['model', 'modelType']
const FORM_FIELDS: readonly RobotFormField[] = ['name', 'modelType', 'operatingTemperature']

/**
 * Maps server field errors onto form fields. `model` (derived from the
 * dropdown) and `modelType` both go to the Model dropdown; keys with no form
 * field are returned as `unmatched` so they can be shown in the top alert.
 */
export function mapServerFieldErrors(serverErrors: FieldErrors): { fieldErrors: FieldErrors; unmatched: string[] } {
  const fieldErrors: FieldErrors = {}
  const unmatched: string[] = []
  for (const [key, messages = []] of Object.entries(serverErrors)) {
    const field = MODEL_ERROR_KEYS.includes(key) ? 'modelType' : key
    if (FORM_FIELDS.includes(field as RobotFormField)) {
      fieldErrors[field] = [...(fieldErrors[field] ?? []), ...messages]
    } else {
      unmatched.push(...messages)
    }
  }
  return { fieldErrors, unmatched }
}
