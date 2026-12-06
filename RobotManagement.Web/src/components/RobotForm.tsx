import { useId, useState, type FormEvent } from 'react'
import { ApiError } from '../api/robotsClient'
import { ROBOT_MODEL_TYPES, ROBOT_RULES, type FieldErrors, type Robot, type RobotModelType } from '../api/types'
import { normalizeModelType, robotModelName, robotModelOptionLabel } from '../robotModel'
import { Modal } from './Modal'
import {
  mapServerFieldErrors,
  validateRobotForm,
  type RobotFormField,
  type RobotFormValues,
} from './robotFormValidation'

export interface RobotFormSubmit {
  name: string
  /** Always derived from modelType (e.g. "Model B"); not user input. */
  model: string
  modelType: RobotModelType
  operatingTemperature: number
}

interface Props {
  mode: 'create' | 'edit'
  robot?: Robot
  /** Should throw an ApiError on failure so server field errors can be shown. */
  onSubmit: (values: RobotFormSubmit) => Promise<void>
  onClose: () => void
}

function initialValues(robot?: Robot): RobotFormValues {
  return {
    name: robot?.name ?? '',
    // Missing or unknown types from the API fall back to 'A', matching the card visual.
    modelType: normalizeModelType(robot?.modelType),
    operatingTemperature: robot ? String(robot.operatingTemperature) : '',
  }
}

export function RobotForm({ mode, robot, onSubmit, onClose }: Props) {
  const uid = useId()
  const titleId = `${uid}-title`
  const [values, setValues] = useState<RobotFormValues>(() => initialValues(robot))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const set = <K extends keyof RobotFormValues>(key: K, value: RobotFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }))

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const clientErrors = validateRobotForm(values)
    setErrors(clientErrors)
    setFormError(null)
    if (Object.keys(clientErrors).length > 0) return

    setSubmitting(true)
    try {
      await onSubmit({
        name: values.name.trim(),
        model: robotModelName(values.modelType),
        modelType: values.modelType,
        operatingTemperature: Number(values.operatingTemperature),
      })
      onClose()
    } catch (error) {
      if (error instanceof ApiError) {
        const { fieldErrors, unmatched } = mapServerFieldErrors(error.fieldErrors)
        setErrors(fieldErrors)
        setFormError([error.message, ...unmatched].join(' '))
      } else {
        setFormError('Something went wrong. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  const fieldProps = (field: RobotFormField) => {
    const hasError = Boolean(errors[field]?.length)
    return {
      id: `${uid}-${field}`,
      name: field,
      'aria-invalid': hasError || undefined,
      'aria-describedby': hasError ? `${uid}-${field}-error` : undefined,
    }
  }

  const fieldError = (field: RobotFormField) =>
    errors[field]?.length ? (
      <p id={`${uid}-${field}-error`} className="field-error">
        {errors[field]!.join(' ')}
      </p>
    ) : null

  return (
    <Modal labelledBy={titleId} onClose={onClose} busy={submitting}>
      <form className="robot-form" onSubmit={handleSubmit} noValidate>
        <h2 id={titleId}>{mode === 'create' ? 'Add robot' : `Edit ${robot?.name ?? 'robot'}`}</h2>

        {formError && (
          <div role="alert" className="form-error">
            {formError}
          </div>
        )}

        <div className="field">
          <label htmlFor={`${uid}-name`}>Name</label>
          <input
            {...fieldProps('name')}
            type="text"
            autoComplete="off"
            maxLength={ROBOT_RULES.nameMax}
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
          />
          {fieldError('name')}
        </div>

        <div className="field">
          <label htmlFor={`${uid}-modelType`}>Model</label>
          <select
            {...fieldProps('modelType')}
            value={values.modelType}
            onChange={(e) => set('modelType', e.target.value as RobotModelType)}
          >
            {ROBOT_MODEL_TYPES.map((type) => (
              <option key={type} value={type}>
                {robotModelOptionLabel(type)}
              </option>
            ))}
          </select>
          {fieldError('modelType')}
        </div>

        <div className="field">
          <label htmlFor={`${uid}-operatingTemperature`}>Operating temperature (°C)</label>
          <input
            {...fieldProps('operatingTemperature')}
            type="number"
            inputMode="decimal"
            step="any"
            min={ROBOT_RULES.tempMin}
            max={ROBOT_RULES.tempMax}
            value={values.operatingTemperature}
            onChange={(e) => set('operatingTemperature', e.target.value)}
          />
          {fieldError('operatingTemperature')}
        </div>

        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving…' : mode === 'create' ? 'Add robot' : 'Save changes'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
