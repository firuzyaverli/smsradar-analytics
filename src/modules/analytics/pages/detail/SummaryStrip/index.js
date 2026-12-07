import { KPI_CARD_CLASS, KPI_TONES, KpiHead, KpiWatermark } from '../../../components'
import { useServiceQuery } from '../../../hooks/useServiceQuery'
import { formatDisplayDate, formatDisplayRange } from '../../../utils/dates'
import { formatNumber } from '../../../utils/format'

const NOTE_PARTIAL = 'İnterval tam əhatə olunmayıb'
const GRID_CLASS = 'grid grid-cols-1 gap-[var(--layout-gap)] sm:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]'

/**
 * Summary cards of a detail page (spec §12). Values cover the selected range and do not
 * depend on table filters or search. null → "—" (never a partial sum).
 * `groups` ([{ title, keys }]) splits the cards into titled rows; one query feeds them all.
 */
export function SummaryStrip({
  title,
  items,
  groups,
  load,
  from,
  to,
  refreshToken,
}

) {
  const { state } = useServiceQuery(load, refreshToken)
  const result = state.status === 'success' ? state.data : state.status === 'loading' ? state.previous : undefined
  const loading = !result && state.status !== 'error'

  const renderCard = (item, i) => {
    const value = result?.data[item.key] ?? null
    // Snapshot cards = the last day's state; range cards = events during the whole interval.
    const period = item.scope === 'snapshot' ? `${formatDisplayDate(to)} vəziyyəti` : `${formatDisplayRange(from, to)} ərzində`
    return (
      <article key={item.key} data-summary={item.key} className={KPI_CARD_CLASS} title={item.hint ? `${period}. ${item.hint}` : period}>
        <KpiWatermark />
        <KpiHead
          icon={item.icon}
          tone={item.tone ?? KPI_TONES[i % KPI_TONES.length]}
          busy={loading}
          value={loading ? <span className="inline-block h-7 w-16 animate-pulse rounded bg-neutral-bg align-middle" /> : formatNumber(value)}
          label={item.label}
          caption={period}
        />
        {!loading && value === null && result?.availability === 'PARTIAL' && <p className="mt-2 text-caption text-text-secondary">{NOTE_PARTIAL}</p>}
      </article>
    )
  }

  if (!groups) {
    return (
      <section aria-label={title} className={GRID_CLASS}>
        {items.map(renderCard)}
      </section>
    )
  }

  return (
    <section aria-label={title} className="flex flex-col gap-[var(--layout-gap)]">
      {groups.map((group) => (
        <div key={group.title} role="group" aria-label={group.title} className="flex flex-col gap-2">
          <h2 className="text-body font-semibold text-text-primary">{group.title}</h2>
          <div className={GRID_CLASS}>{items.filter((item) => group.keys.includes(item.key)).map(renderCard)}</div>
        </div>
      ))}
    </section>
  )
}
