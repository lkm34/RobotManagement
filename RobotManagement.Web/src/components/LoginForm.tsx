import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { ApiError } from '../api/robotsClient'
import type { FieldErrors, LoginRequest } from '../api/types'

type LoginField = 'email' | 'password'
const LOGIN_FIELDS: readonly LoginField[] = ['email', 'password']

export const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password.'
export const RATE_LIMITED_MESSAGE = 'Too many attempts. Try again in a minute.'

interface Props {
  /** Should reject with an ApiError on failure. */
  onLogin: (request: LoginRequest) => Promise<void>
  /** Shown above the form until the first sign-in attempt (e.g. session expired). */
  notice?: string
}

function validate(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {}
  if (!email.trim()) errors.email = ['Enter your email.']
  if (!password) errors.password = ['Enter your password.']
  return errors
}

export function LoginForm({ onLogin, notice }: Props) {
  const uid = useId()
  const titleId = `${uid}-title`
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const inFlight = useRef(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const alertRef = useRef<HTMLDivElement>(null)
  /** Element to focus once the render showing the outcome has committed. */
  const [focusTarget, setFocusTarget] = useState<{ target: LoginField | 'alert' } | null>(null)

  useEffect(() => {
    emailRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!focusTarget) return
    const refs = { email: emailRef, password: passwordRef, alert: alertRef }
    refs[focusTarget.target].current?.focus()
  }, [focusTarget])

  const focusFirstInvalid = (fieldErrors: FieldErrors) => {
    const first = LOGIN_FIELDS.find((f) => fieldErrors[f]?.length)
    setFocusTarget({ target: first ?? 'alert' })
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (inFlight.current) return
    setAttempted(true)
    setFormError(null)
    const clientErrors = validate(email, password)
    setErrors(clientErrors)
    if (Object.keys(clientErrors).length > 0) {
      focusFirstInvalid(clientErrors)
      return
    }

    inFlight.current = true
    setSubmitting(true)
    try {
      await onLogin({ email: email.trim(), password })
      // On success the parent swaps this form for the dashboard.
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setFormError(INVALID_CREDENTIALS_MESSAGE)
        setPassword('')
        setFocusTarget({ target: 'password' })
      } else if (error instanceof ApiError && error.status === 429) {
        setFormError(RATE_LIMITED_MESSAGE)
        setFocusTarget({ target: 'alert' })
      } else if (error instanceof ApiError && error.status === 400) {
        const fieldErrors: FieldErrors = {}
        const unmatched: string[] = []
        for (const [key, messages] of Object.entries(error.fieldErrors)) {
          if ((LOGIN_FIELDS as readonly string[]).includes(key)) fieldErrors[key] = messages
          else unmatched.push(...(messages ?? []))
        }
        setErrors(fieldErrors)
        const hasFieldErrors = Object.keys(fieldErrors).length > 0
        if (!hasFieldErrors || unmatched.length > 0) {
          setFormError(unmatched.length > 0 ? unmatched.join(' ') : error.message)
        }
        focusFirstInvalid(fieldErrors)
      } else if (error instanceof ApiError && error.status === 0) {
        setFormError(error.message)
        setFocusTarget({ target: 'alert' })
      } else {
        setFormError('Sign-in failed. Please try again.')
        setFocusTarget({ target: 'alert' })
      }
    } finally {
      inFlight.current = false
      setSubmitting(false)
    }
  }

  const fieldProps = (field: LoginField) => {
    const hasError = Boolean(errors[field]?.length)
    return {
      id: `${uid}-${field}`,
      name: field,
      'aria-invalid': hasError || undefined,
      'aria-describedby': hasError ? `${uid}-${field}-error` : undefined,
    }
  }

  const fieldError = (field: LoginField) =>
    errors[field]?.length ? (
      <p id={`${uid}-${field}-error`} className="field-error">
        {errors[field]!.join(' ')}
      </p>
    ) : null

  return (
    <section className="login-panel" aria-labelledby={titleId}>
      <form className="login-form" onSubmit={handleSubmit} noValidate aria-busy={submitting || undefined}>
        <h2 id={titleId}>Sign in</h2>

        {notice && !attempted && (
          <p className="form-notice" role="status">
            {notice}
          </p>
        )}

        {formError && (
          <div ref={alertRef} role="alert" className="form-error" tabIndex={-1}>
            {formError}
          </div>
        )}

        <div className="field">
          <label htmlFor={`${uid}-email`}>Email</label>
          <input
            {...fieldProps('email')}
            ref={emailRef}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {fieldError('email')}
        </div>

        <div className="field">
          <label htmlFor={`${uid}-password`}>Password</label>
          <input
            {...fieldProps('password')}
            ref={passwordRef}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {fieldError('password')}
        </div>

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </section>
  )
}
