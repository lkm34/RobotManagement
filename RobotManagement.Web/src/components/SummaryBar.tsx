interface Props {
  total: number
  online: number
  offline: number
  refreshing: boolean
  onRefresh: () => void
  onAdd: () => void
}

export function SummaryBar({ total, online, offline, refreshing, onRefresh, onAdd }: Props) {
  return (
    <section className="summary-bar" aria-label="Fleet summary">
      <dl className="summary-stats">
        <div>
          <dt>Total</dt>
          <dd>{total}</dd>
        </div>
        <div className="is-online">
          <dt>Online</dt>
          <dd>{online}</dd>
        </div>
        <div className="is-offline">
          <dt>Offline</dt>
          <dd>{offline}</dd>
        </div>
      </dl>
      <div className="summary-actions">
        <button type="button" className="btn" onClick={onRefresh} disabled={refreshing}>
          {refreshing ? 'Refreshing…' : 'Refresh'}
        </button>
        <button type="button" className="btn btn-primary" onClick={onAdd}>
          Add robot
        </button>
      </div>
    </section>
  )
}
