import { statusStyle } from './statusStyle'
import type { RobotVisualProps } from './types'

/** Model C: industrial robot arm. */
export function RobotModelC({ online, size = 120 }: RobotVisualProps) {
  return (
    <svg
      className={`robot-visual ${statusStyle(online).className}`}
      data-model="C"
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 120 120"
    >
      {/* base */}
      <rect x="18" y="98" width="52" height="12" rx="3" fill="#334155" />
      <rect x="28" y="84" width="32" height="16" rx="4" fill="#eab308" />
      <circle className="status-led" cx="44" cy="92" r="4" />
      {/* lower arm */}
      <line x1="44" y1="82" x2="58" y2="44" stroke="#f59e0b" strokeWidth="12" strokeLinecap="round" />
      <circle cx="44" cy="82" r="7" fill="#475569" />
      {/* upper arm */}
      <line x1="58" y1="44" x2="94" y2="30" stroke="#f59e0b" strokeWidth="10" strokeLinecap="round" />
      <circle cx="58" cy="44" r="7" fill="#475569" />
      <circle cx="94" cy="30" r="5" fill="#475569" />
      {/* gripper */}
      <path d="M96 34 L104 46 L98 48" fill="none" stroke="#334155" strokeWidth="4" strokeLinecap="round" />
      <path d="M98 28 L110 34 L106 40" fill="none" stroke="#334155" strokeWidth="4" strokeLinecap="round" />
    </svg>
  )
}
