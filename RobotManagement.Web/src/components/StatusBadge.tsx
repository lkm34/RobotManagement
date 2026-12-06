import { statusStyle } from '../visuals/statusStyle'

export function StatusBadge({ isOnline }: { isOnline: boolean }) {
  const { className, label } = statusStyle(isOnline)
  return <span className={`badge ${className}`}>{label}</span>
}
