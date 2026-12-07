import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../api/robotsClient'
import { AUTH_RULES, type ChangePasswordRequest, type FieldErrors } from '../api/types'
import { RATE_LIMITED_MESSAGE } from './LoginForm'
import { Modal } from './Modal'

type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword'
const PASSWORD_FIELDS: readonly PasswordField[] = ['currentPassword', 'newPassword', 'confirmPassword']

interface Props {
  /** Should reject with an ApiError on failure so server field errors can be shown. */
  onSubmit: (request: ChangePasswordRequest) => Promise<void>
  /** Called after a successful change (the parent closes the dialog and confirms). */
  onSuccess: () => void
  onClose: () => void
}

type Values = Record<PasswordField, string>

function validate(values: Values): FieldErrors {
  const errors: FieldErrors = {}
  if (!values.currentPassword) errors.currentPassword = ['Enter your current password.']
  if (values.newPassword.length < AUTH_RULES.passwordMin) {
    errors.newPassword = [`Use at least ${AUTH_RULES.passwordMin} characters.`]
  }
  if (values.confirmPassword !== values.newPassword) {
    errors.confirmPassword = ['Passwords do not match.']
  }
  return errors
}

export function ChangePasswordForm({ onSubmit, onSuccess, onClose }: Props) {
  const uid = useId()
  const titleId = `${uid}-title`
  const [values, setValues] = useState<Values>({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const inFlight = useRef(false)
  const formRef = useRef<HTMLFormElement>(null)
  const [focusTarget, setFocusTarget] = useState<{ target: PasswordField | 'alert' } | null>(null)

  useEffect(() => {
    if (!focusTarget) return
    const element =
      focusTarget.target === 'alert'
        ? formRef.current?.querySelector<HTMLElement>('[role="alert"]')
        : document.getElementById(`${uid}-${focusTarget.target}`)
    element?.focus()
  }, [focusTarget, uid])

  const set = (field: PasswordField, value: string) => setValues((prev) => ({ ...prev, [field]: value }))

  const focusFirstInvalid = (fieldErrors: FieldErrors) => {
    const first = PASSWORD_FIELDS.find((f) => fieldErrors[f]?.length)
    setFocusTarget({ target: first ?? 'alert' })
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (inFlight.current) return
    setFormError(null)
    const clientErrors = validate(values)
    setErrors(clientErrors)
    if (Object.keys(clientErrors).length > 0) {
      focusFirstInvalid(clientErrors)
      return
    }

    inFlight.current = true
    setSubmitting(true)
    try {
      await onSubmit({ currentPassword: values.currentPassword, newPassword: values.newPassword })
      onSuccess()
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        const fieldErrors: FieldErrors = {}
        const unmatched: string[] = []
        for (const [key, messages] of Object.entries(error.fieldErrors)) {
          if ((PASSWORD_FIELDS as readonly string[]).includes(key)) fieldErrors[key] = messages
          else unmatched.push(...(messages ?? []))
        }
        setErrors(fieldErrors)
        if (Object.keys(fieldErrors).length === 0 || unmatched.length > 0) {
          setFormError(unmatched.length > 0 ? unmatched.join(' ') : error.message)
        }
        focusFirstInvalid(fieldErrors)
      } else {
        setFormError(
          error instanceof ApiError && error.status === 429
            ? RATE_LIMITED_MESSAGE
            : error instanceof Error
              ? `Could not change the password: ${error.message}`
              : 'Something went wrong. Please try again.',
        )
        setFocusTarget({ target: 'alert' })
      }
    } finally {
      inFlight.current = false
      setSubmitting(false)
    }
  }

  const field = (
    name: PasswordField,
    label: string,
    autoComplete: string,
    options: { autoFocus?: boolean; hint?: string } = {},
  ) => {
    const hasError = Boolean(errors[name]?.length)
    const hintId = options.hint ? `${uid}-${name}-hint` : undefined
    const describedBy = [hintId, hasError ? `${uid}-${name}-error` : undefined].filter(Boolean).join(' ')
    return (
      <div className="field">
        <label htmlFor={`${uid}-${name}`}>{label}</label>
        <input
          id={`${uid}-${name}`}
          name={name}
          type="password"
          autoComplete={autoComplete}
          autoFocus={options.autoFocus}
          aria-invalid={hasError || undefined}
          aria-describedby={describedBy || undefined}
          value={values[name]}
          onChange={(e) => set(name, e.target.value)}
        />
        {options.hint && (
          <p id={hintId} className="field-hint">
            {options.hint}
          </p>
        )}
        {hasError && (
          <p id={`${uid}-${name}-error`} className="field-error">
            {errors[name]!.join(' ')}
          </p>
        )}
      </div>
    )
  }

  return (
    <Modal labelledBy={titleId} onClose={onClose} busy={submitting}>
      <form ref={formRef} className="robot-form" onSubmit={handleSubmit} noValidate>
        <h2 id={titleId}>Change password</h2>

        {formError && (
          <div role="alert" className="form-error" tabIndex={-1}>
            {formError}
          </div>
        )}

        {field('currentPassword', 'Current password', 'current-password', { autoFocus: true })}
        {field('newPassword', 'New password', 'new-password', {
          hint: `At least ${AUTH_RULES.passwordMin} characters.`,
        })}
        {field('confirmPassword', 'Confirm new password', 'new-password')}

        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving…' : 'Change password'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
