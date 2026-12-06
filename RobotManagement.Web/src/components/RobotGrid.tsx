import type { Robot } from '../api/types'
import { RobotCard } from './RobotCard'

interface Props {
  robots: Robot[]
  pendingIds: ReadonlySet<number>
  onToggleStatus: (robot: Robot, next: boolean) => void
  onEdit: (robot: Robot) => void
  onDelete: (robot: Robot) => void
}

export function RobotGrid({ robots, pendingIds, ...handlers }: Props) {
  return (
    <ul className="robot-grid">
      {robots.map((robot) => (
        <li key={robot.id}>
          <RobotCard robot={robot} pending={pendingIds.has(robot.id)} {...handlers} />
        </li>
      ))}
    </ul>
  )
}
