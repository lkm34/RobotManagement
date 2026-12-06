import { statusStyle } from './statusStyle'
import type { RobotVisualProps } from './types'

/** Model B: biped humanoid. */
export function RobotModelB({ online, size = 120 }: RobotVisualProps) {
  return (
    <svg
      className={`robot-visual ${statusStyle(online).className}`}
      data-model="B"
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 120 120"
    >
      {/* head */}
      <rect x="44" y="8" width="32" height="24" rx="7" fill="#8b5cf6" />
      <circle cx="54" cy="20" r="4" fill="#ede9fe" />
      <circle cx="66" cy="20" r="4" fill="#ede9fe" />
      <rect x="56" y="32" width="8" height="5" fill="#64748b" />
      {/* torso */}
      <rect x="38" y="37" width="44" height="38" rx="8" fill="#6366f1" />
      <circle className="status-led" cx="60" cy="52" r="5" />
      <rect x="48" y="62" width="24" height="5" rx="2" fill="#c7d2fe" />
      {/* arms */}
      <rect x="24" y="40" width="11" height="32" rx="5" fill="#818cf8" />
      <rect x="85" y="40" width="11" height="32" rx="5" fill="#818cf8" />
      {/* legs */}
      <rect x="44" y="77" width="12" height="30" rx="5" fill="#4f46e5" />
      <rect x="64" y="77" width="12" height="30" rx="5" fill="#4f46e5" />
      <rect x="40" y="105" width="20" height="8" rx="3" fill="#1e293b" />
      <rect x="60" y="105" width="20" height="8" rx="3" fill="#1e293b" />
    </svg>
  )
}
