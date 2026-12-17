import { useId, useState } from 'react'
import { MonthlyChart } from '../../../charts'
import { ChartCard } from '../../../components'
import { MESSAGES } from '../../../registry/labels'
import { formatNumber } from '../../../utils/format'

/**
 * Chart card of a month-by-month (or day-by-day) chart + the keyboard / screen-reader path to its
 * lists. `actions` = controls in the card header (e.g. the day chart's month picker).
 */
export function MonthlyCard({ id, wide, title, period, state, data, onRetry, onDrill, actions, pickerLabel, children }) {
  const select = onDrill && data ? (s, i) => s >= 0 && i >= 0 && data.series[s].data[i] > 0 && onDrill(data.drillOf(data.series[s].id, i)) : undefined
  // an answer without a single month: the card says so instead of drawing an empty chart (17.12.2026)
  const noMonths = state === 'SUCCESS' && data?.months.length === 0
  return (
    <div className={`flex min-w-0 flex-col gap-3${wide ? ' xl:col-span-2' : ''}`}>
      <ChartCard
        id={`lifecycle-${id}`}
        title={title}
        period={period}
        state={noMonths ? 'UNAVAILABLE' : state}
        unavailableMessage={noMonths ? MESSAGES.noDataInRange : 'Seçilmiş parametrlər üzrə hesablama mümkün deyil'}
        table={data?.table}
        onRetry={onRetry}
        actions={actions}
      >
        {data && <MonthlyChart data={data} onSelect={select} />}
      </ChartCard>
      {data && onDrill && data.months.length > 0 && <MonthChips title={title} data={data} onDrill={onDrill} pickerLabel={pickerLabel} />}
      {children}
    </div>
  )
}

/** Period picker + one chip per category of that month / day (the latest by default). */
export function MonthChips({ title, data, onDrill, pickerLabel = 'ay' }) {
  const monthId = useId()
  const [picked, setPicked] = useState(null)
  const i = data.months.includes(picked) ? data.months.indexOf(picked) : data.months.length - 1
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <label htmlFor={monthId} className="sr-only">
        {title}: {pickerLabel}
      </label>
      <select id={monthId} value={data.months[i]} onChange={(e) => setPicked(e.target.value)} className="h-7 rounded-[var(--radius-control)] border border-border bg-card px-2 text-caption">
        {data.months.map((m, n) => (
          <option key={m} value={m}>
            {data.titles[n]}
          </option>
        ))}
      </select>
      <ul aria-label={`${title}: kateqoriyalar`} className="contents">
        {data.chips.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              disabled={s.data[i] === 0}
              onClick={() => onDrill(data.drillOf(s.id, i))}
              className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 text-caption text-text-primary hover:bg-neutral-bg disabled:opacity-50"
            >
              <span className="size-2 rounded-full" style={{ background: s.color }} aria-hidden="true" />
              {s.name}: <span className="tabular-nums">{formatNumber(s.data[i])}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
