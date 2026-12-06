import { ROBOT_MODEL_TYPES, type RobotModelType } from './api/types'

/**
 * Missing or unknown model types from the API fall back to 'A' (the rover),
 * matching the card visual.
 */
export function normalizeModelType(value: unknown): RobotModelType {
  return ROBOT_MODEL_TYPES.includes(value as RobotModelType) ? (value as RobotModelType) : 'A'
}

/**
 * The robot's model name, derived from its type (e.g. "Model B"). This is the
 * single source for both the `model` string sent to the API and the card text.
 */
export function robotModelName(modelType: RobotModelType): string {
  return `Model ${modelType}`
}

const MODEL_KIND: Record<RobotModelType, string> = { A: 'rover', B: 'biped', C: 'arm' }

/** Dropdown label, e.g. "Model B (biped)". */
export function robotModelOptionLabel(modelType: RobotModelType): string {
  return `${robotModelName(modelType)} (${MODEL_KIND[modelType]})`
}
