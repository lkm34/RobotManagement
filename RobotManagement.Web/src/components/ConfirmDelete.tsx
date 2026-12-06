import { useId, useState } from 'react'
import type { Robot } from '../api/types'
import { Modal } from './Modal'

interface Props {
  robot: Robot
  onConfirm: () => Promise<void>
  onClose: () => void
}

export function ConfirmDelete({ robot, onConfirm, onClose }: Props) {
  const titleId = `${useId()}-title`
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleConfirm = async () => {
    setDeleting(true)
    setError(null)
    try {
      await onConfirm()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.')
      setDeleting(false)
    }
  }

  return (
    <Modal labelledBy={titleId} onClose={onClose} busy={deleting}>
      <div className="confirm-delete">
        <h2 id={titleId}>Delete {robot.name}?</h2>
        <p>This permanently removes the robot. This cannot be undone.</p>
        {error && (
          <div role="alert" className="form-error">
            {error}
          </div>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn" onClick={onClose} disabled={deleting} autoFocus>
            Cancel
          </button>
          <button type="button" className="btn btn-danger" onClick={handleConfirm} disabled={deleting}>
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
