import { AlertTriangle, Table2 } from 'lucide-react'
import { useId, useState } from 'react'
import { MESSAGES } from '../../registry/labels'
import { CHART_HEIGHT } from '../../charts/options'
import { ErrorState } from '../StateViews'

/**
 * Chart card (spec §10): fixed layout regardless of state, table view for accessibility
 * (dataviz: every chart has a table alternative; also the contrast relief for gray marks).
 */
export function ChartCard({ id, title, period, state, unavailableMessage, note, actions, table, onRetry, children }) {
  const [asTable, setAsTable] = useState(false)
  const headingId = useId()
  const hasData = state === 'SUCCESS' || state === 'EMPTY' || state === 'PARTIAL'

  let body
  if (state === 'LOADING') {
    body = (
      <div role="status" aria-busy="true" className="animate-pulse rounded-[var(--radius-card)] bg-neutral-bg" style={{ height: CHART_HEIGHT }}>
        <span className="sr-only">Yüklənir…</span>
      </div>
    )
  } else if (state === 'ERROR') {
    body = <ErrorState onRetry={onRetry} />
  } else if (state === 'UNAVAILABLE') {
    body = (
      <div className="flex items-center justify-center text-center text-body text-text-secondary" style={{ height: CHART_HEIGHT }} role="status">
        {unavailableMessage ?? MESSAGES.noDataInRange}
      </div>
    )
  } else if (asTable) {
    body = (
      <div className="overflow-auto" style={{ maxHeight: CHART_HEIGHT }}>
        <table className="w-full border-collapse text-table-cell">
          <caption className="sr-only">
            {title}, {period}
          </caption>
          <thead className="sticky top-0 bg-card">
            <tr>
              {table.columns.map((c, i) => (
                <th key={c} scope="col" className={`border-b border-border px-2 py-2 text-table-header ${i === 0 ? 'text-left' : 'text-right'}`}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => (
              <tr key={r[0]} className="border-b border-border last:border-0">
                {r.map((cell, i) =>
                  i === 0 ? (
                    <th key={i} scope="row" className="px-2 py-2 text-left font-normal">
                      {cell}
                    </th>
                  ) : (
                    <td key={i} className="px-2 py-2 text-right tabular-nums">
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  } else {
    body = children
  }

  return (
    <section
      aria-labelledby={headingId}
      data-chart={id}
      data-state={state}
      className="flex min-h-[var(--chart-min-height)] min-w-0 flex-col rounded-[var(--radius-card)] border border-border bg-card p-[var(--layout-card-padding)] shadow-[var(--shadow-card)]"
    >
      <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id={headingId} className="text-section-title text-text-primary">
            {title}
          </h2>
          <p className="text-caption text-text-secondary">{period}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          {hasData && (
            <button
              type="button"
              aria-pressed={asTable}
              aria-label={`${title}: cədvəl görünüşü`}
              title="Cədvəl görünüşü"
              onClick={() => setAsTable((t) => !t)}
              className={`inline-flex size-8 items-center justify-center rounded-[var(--radius-control)] border ${
                asTable ? 'border-primary text-primary' : 'border-border text-text-secondary hover:bg-neutral-bg'
              }`}
            >
              <Table2 size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>
      {state === 'PARTIAL' && (
        <p className="mb-2 inline-flex items-center gap-1 text-caption text-warning-text">
          <AlertTriangle size={14} aria-hidden="true" /> Qismən məlumat — boş günlər qrafikdə boşluq kimi göstərilir
        </p>
      )}
      {note && hasData && <p className="mb-2 text-caption text-text-secondary">{note}</p>}
      <div className="min-w-0 flex-1">{body}</div>
    </section>
  )
}
