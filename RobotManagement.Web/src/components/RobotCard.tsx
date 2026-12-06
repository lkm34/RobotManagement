import type { Robot } from '../api/types'
import { formatTemperature } from '../format'
import { normalizeModelType, robotModelName } from '../robotModel'
import { RobotVisual } from '../visuals/RobotVisual'
import { statusStyle } from '../visuals/statusStyle'
import { StatusBadge } from './StatusBadge'
import { StatusToggle } from './StatusToggle'

interface Props {
  robot: Robot
  pending?: boolean
  onToggleStatus: (robot: Robot, next: boolean) => void
  onEdit: (robot: Robot) => void
  onDelete: (robot: Robot) => void
}

export function RobotCard({ robot, pending = false, onToggleStatus, onEdit, onDelete }: Props) {
  const headingId = `robot-${robot.id}-name`
  return (
    <article
      className={`robot-card ${statusStyle(robot.isOnline).className}`}
      aria-labelledby={headingId}
      aria-busy={pending || undefined}
    >
      <div className="robot-card-visual">
        <RobotVisual modelType={robot.modelType} online={robot.isOnline} />
      </div>
      <div className="robot-card-header">
        <h3 id={headingId}>{robot.name}</h3>
        <StatusBadge isOnline={robot.isOnline} />
      </div>
      <dl className="robot-card-details">
        <div>
          <dt>Model</dt>
          {/* Derived from modelType; legacy free-text `model` values are not shown. */}
          <dd>{robotModelName(normalizeModelType(robot.modelType))}</dd>
        </div>
        <div>
          <dt>Temperature</dt>
          <dd>{formatTemperature(robot.operatingTemperature)}</dd>
        </div>
      </dl>
      <div className="robot-card-actions">
        <StatusToggle
          isOnline={robot.isOnline}
          robotName={robot.name}
          id={`robot-${robot.id}-switch`}
          pending={pending}
          onChange={(next) => onToggleStatus(robot, next)}
        />
        <div className="robot-card-buttons">
          <button type="button" className="btn" onClick={() => onEdit(robot)} aria-label={`Edit ${robot.name}`}>
            Edit
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => onDelete(robot)}
            aria-label={`Delete ${robot.name}`}
          >
            Delete
          </button>
        </div>
      </div>
    </article>
  )
}
