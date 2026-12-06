import { useEffect, useRef, type ReactNode } from 'react'

interface Props {
  labelledBy: string
  onClose: () => void
  children: ReactNode
  className?: string
  /** While true, Escape (the native `cancel` event) cannot close the dialog. */
  busy?: boolean
}

/**
 * Thin wrapper around the native <dialog> element, opened modally on mount.
 * Escape and backdrop-less close both route through onClose.
 */
export function Modal({ labelledBy, onClose, children, className, busy = false }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const onCloseRef = useRef(onClose)
  const busyRef = useRef(busy)

  useEffect(() => {
    onCloseRef.current = onClose
    busyRef.current = busy
  }, [onClose, busy])

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (!dialog.open) dialog.showModal()
    // Browsers fire `close` asynchronously. In development, React StrictMode runs this
    // effect twice: the first cleanup's close() delivers its event *after* the second
    // run has reopened the dialog. Only treat `close` as real if the dialog is shut.
    const handleClose = () => {
      if (!dialog.open) onCloseRef.current()
    }
    // Keep the dialog open mid-request so its result/error isn't lost.
    const handleCancel = (event: Event) => {
      if (busyRef.current) event.preventDefault()
    }
    dialog.addEventListener('close', handleClose)
    dialog.addEventListener('cancel', handleCancel)
    return () => {
      dialog.removeEventListener('close', handleClose)
      dialog.removeEventListener('cancel', handleCancel)
      if (dialog.open) dialog.close()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      aria-busy={busy || undefined}
      className={`modal ${className ?? ''}`.trim()}
    >
      {children}
    </dialog>
  )
}
