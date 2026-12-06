export interface StatusStyle {
  className: string
  label: 'Online' | 'Offline'
}

/** Maps a robot's online state to its CSS modifier class and visible text label. */
export function statusStyle(isOnline: boolean): StatusStyle {
  return isOnline
    ? { className: 'is-online', label: 'Online' }
    : { className: 'is-offline', label: 'Offline' }
}
