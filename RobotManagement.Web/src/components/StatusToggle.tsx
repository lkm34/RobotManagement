import { statusStyle } from '../visuals/statusStyle'

interface Props {
  isOnline: boolean
  robotName: string
  id?: string
  /** While pending, clicks are ignored but the switch stays focusable. */
  pending?: boolean
  onChange: (next: boolean) => void
}

/**
 * Accessible on/off switch for a robot's online status. Uses aria-disabled
 * rather than native `disabled` so keyboard focus isn't lost mid-request.
 */
export function StatusToggle({ isOnline, robotName, id, pending = false, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      id={id}
      aria-checked={isOnline}
      aria-disabled={pending || undefined}
      aria-label={`Online status for ${robotName}`}
      className={`switch ${statusStyle(isOnline).className}`}
      onClick={() => {
        if (!pending) onChange(!isOnline)
      }}
    >
      <span className="switch-track" aria-hidden="true">
        <span className="switch-thumb" />
      </span>
      <span className="switch-text" aria-hidden="true">
        {isOnline ? 'On' : 'Off'}
      </span>
    </button>
  )
}
