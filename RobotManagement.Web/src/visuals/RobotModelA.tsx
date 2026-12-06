import { statusStyle } from './statusStyle'
import type { RobotVisualProps } from './types'

/** Model A: wheeled rover. */
export function RobotModelA({ online, size = 120 }: RobotVisualProps) {
  return (
    <svg
      className={`robot-visual ${statusStyle(online).className}`}
      data-model="A"
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 120 120"
    >
      {/* antenna + mast */}
      <line x1="38" y1="20" x2="38" y2="44" stroke="#64748b" strokeWidth="3" />
      <circle className="status-led" cx="38" cy="18" r="5" />
      {/* camera head */}
      <rect x="62" y="30" width="30" height="18" rx="5" fill="#0ea5e9" />
      <circle cx="84" cy="39" r="5" fill="#e0f2fe" />
      <circle cx="84" cy="39" r="2.5" fill="#0c4a6e" />
      <rect x="72" y="48" width="6" height="10" fill="#64748b" />
      {/* chassis */}
      <rect x="18" y="56" width="84" height="30" rx="8" fill="#f97316" />
      <rect x="26" y="63" width="36" height="8" rx="3" fill="#fed7aa" />
      {/* wheels */}
      {[30, 60, 90].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="94" r="12" fill="#1e293b" />
          <circle cx={cx} cy="94" r="5" fill="#94a3b8" />
        </g>
      ))}
    </svg>
  )
}
