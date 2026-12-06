import { useRef, type KeyboardEvent } from 'react'

export type RobotFilter = 'all' | 'online' | 'offline'

const FILTERS: { value: RobotFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'online', label: 'Online' },
  { value: 'offline', label: 'Offline' },
]

interface Props {
  value: RobotFilter
  counts: Record<RobotFilter, number>
  onChange: (value: RobotFilter) => void
  panelId: string
}

/** WAI-ARIA tabs (automatic activation) for filtering the robot list. */
export function FilterTabs({ value, counts, onChange, panelId }: Props) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next: number | null = null
    if (event.key === 'ArrowRight') next = (index + 1) % FILTERS.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + FILTERS.length) % FILTERS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = FILTERS.length - 1
    if (next === null) return
    event.preventDefault()
    onChange(FILTERS[next].value)
    refs.current[next]?.focus()
  }

  return (
    <div role="tablist" aria-label="Filter robots by status" className="filter-tabs">
      {FILTERS.map((filter, index) => {
        const selected = filter.value === value
        return (
          <button
            key={filter.value}
            ref={(el) => {
              refs.current[index] = el
            }}
            type="button"
            role="tab"
            id={`filter-tab-${filter.value}`}
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            className="filter-tab"
            onClick={() => onChange(filter.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {filter.label} <span className="filter-count">({counts[filter.value]})</span>
          </button>
        )
      })}
    </div>
  )
}
