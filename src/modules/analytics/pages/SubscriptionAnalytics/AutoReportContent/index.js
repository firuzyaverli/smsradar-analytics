import { FileSearch, Repeat, UserCheck, UserX } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { ordinalColors } from '../../../charts/palette'
import { KPI_CARD_CLASS, KpiHead, KpiWatermark } from '../../../components'
import { useServiceQuery } from '../../../hooks/useServiceQuery'
import { AUTO_REPORT_CHARTS, AUTO_REPORT_USER_CARDS } from '../../../registry/autoReportMetrics'
import { useAnalyticsService } from '../../../services/ServiceContext'
import { formatDisplayDate } from '../../../utils/dates'
import { formatNumber } from '../../../utils/format'
import { autoReportDailyData, autoReportMonthlyData } from '../autoReportModel'
import { formatShare, monthLabel } from '../model'
import { MonthlyCard } from '../MonthlyCard'

/**
 * Avto hesabat tab: a one-time paid report on a car's history (3 AZN / 6 AZN) — not a
 * subscription, so there is no active / former / returning here. Everything counts payment
 * attempts up to the as-of date: Uğurlu (sold reports) / Uğursuz, by package, by month and by day;
 * the user cards count who bought. Every number opens its list (same predicate as the count).
 */

const [SUCCESS_DOT, SUCCESS_DARK] = ordinalColors(2, 'blue')
const [, FAILED_DOT] = ordinalColors(2, 'orange')

const USER_CARD_LOOK = {
  buyers: { icon: UserCheck, tone: 'blue' },
  repeatBuyers: { icon: Repeat, tone: 'violet' },
  failedOnly: { icon: UserX, tone: 'red' },
}

/** Query state: keeps the previous result while reloading (stable layout). */
function useQuery(load, refreshToken) {
  const { state, refresh } = useServiceQuery(load, refreshToken)
  const result = state.status === 'success' ? state.data : state.status === 'loading' ? state.previous : undefined
  return { result, error: state.status === 'error', refresh }
}

const stateOf = (q) => (q.error ? 'ERROR' : !q.result ? 'LOADING' : q.result.availability === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'SUCCESS')

export function AutoReportContent({ result, query, refreshToken, canDrill, onDrill }) {
  const { cards } = result.data
  const drill = canDrill ? onDrill : null
  return (
    <>
      <p className="-mt-2 text-caption text-text-secondary">
        Avto hesabat · {formatDisplayDate(query.asOf)} günün sonu (Bakı vaxtı). Abunəlik deyil, birdəfəlik ödənişdir: istifadəçi maşının
        tarixçəsini yoxlamaq üçün 3 AZN və ya 6 AZN ödəyir. Hər ödəniş cəhdi ayrıca sayılır, bir istifadəçi bir neçə maşını yoxlaya bilər.
        {canDrill ? ' Siyahını görmək üçün karta və ya qrafikdəki sütuna klikləyin.' : ''}
      </p>
      <AttemptsCard cards={cards} onDrill={drill} />
      <section aria-label="Avto hesabat — istifadəçilər" className="grid grid-cols-1 gap-[var(--layout-gap)] sm:grid-cols-2 xl:grid-cols-3">
        {AUTO_REPORT_USER_CARDS.map((card) => (
          <UserCard key={card.id} card={card} cards={cards} onDrill={drill} />
        ))}
      </section>
      <section aria-label="Avto hesabat qrafikləri" className="grid grid-cols-1 gap-[var(--layout-gap)]">
        <MonthlyAttempts query={query} refreshToken={refreshToken} onDrill={drill} />
        <DailyAttempts query={query} refreshToken={refreshToken} onDrill={drill} />
      </section>
    </>
  )
}

const rowClass = 'flex w-full items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border px-3 py-2 text-left'

/** One clickable figure of the attempts card (label, note, count, share). */
function Part({ id, label, note, count, base, dot, onDrill }) {
  const content = (
    <>
      <span className="flex min-w-0 items-start gap-2">
        <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: dot }} aria-hidden="true" />
        <span className="min-w-0">
          <span className="block text-body text-text-primary">{label}</span>
          <span className="block text-caption text-text-secondary">{note}</span>
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-section-title font-bold tabular-nums text-text-primary" data-value={count}>
          {formatNumber(count)}
        </span>
        <span className="block text-caption text-text-secondary">{formatShare(count, base)}</span>
      </span>
    </>
  )
  return (
    <li data-total-part={id}>
      {onDrill && count > 0 ? (
        <button type="button" onClick={() => onDrill({ cardId: id })} aria-label={`${label}: ${formatNumber(count)} — siyahını aç`} className={`${rowClass} hover:bg-neutral-bg`}>
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
    </li>
  )
}

/** "Ümumi ödəniş cəhdləri" = Uğurlu + Uğursuz; Uğurlu = 3 AZN + 6 AZN. */
function AttemptsCard({ cards, onDrill }) {
  const head = (
    <KpiHead icon={FileSearch} tone="blue" value={formatNumber(cards.total)} valueAttr={String(cards.total)} label="Ümumi ödəniş cəhdləri" caption="Uğurlu + uğursuz, vəziyyət tarixinədək" />
  )
  return (
    <section aria-label="Ümumi ödəniş cəhdləri" className={KPI_CARD_CLASS} data-card="total">
      <KpiWatermark />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="lg:w-64 lg:shrink-0">
          {onDrill && cards.total > 0 ? (
            <button
              type="button"
              onClick={() => onDrill({ cardId: 'total' })}
              aria-label={`Ümumi ödəniş cəhdləri: ${formatNumber(cards.total)} — siyahını aç`}
              className="-m-2 rounded-xl p-2 text-left hover:bg-neutral-bg/60"
            >
              {head}
            </button>
          ) : (
            head
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3 lg:flex-row">
          <div className="min-w-0 flex-1">
            <h2 className="mb-2 text-caption font-semibold text-text-secondary">Ümumi cəhdlərdən</h2>
            <ul className="grid grid-cols-1 gap-2">
              <Part id="success" label="Uğurlu" note="pulu çıxıb, hesabat verilib" count={cards.success} base={cards.total} dot={SUCCESS_DARK} onDrill={onDrill} />
              <Part id="failed" label="Uğursuz" note="pulu çıxmayıb" count={cards.failed} base={cards.total} dot={FAILED_DOT} onDrill={onDrill} />
            </ul>
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="mb-2 text-caption font-semibold text-text-secondary">Uğurlu (satılan hesabatlar) — paketə görə</h2>
            <ul className="grid grid-cols-1 gap-2">
              <Part id="successAzn3" label="3 AZN" note="satılan 3 AZN-lik hesabat" count={cards.successAzn3} base={cards.success} dot={SUCCESS_DOT} onDrill={onDrill} />
              <Part id="successAzn6" label="6 AZN" note="satılan 6 AZN-lik hesabat" count={cards.successAzn6} base={cards.success} dot={SUCCESS_DARK} onDrill={onDrill} />
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}

/** How a user card relates to the others (buyers + failedOnly = everyone who tried). */
function userRelation(id, cards) {
  const tried = cards.buyers + cards.failedOnly
  if (id === 'repeatBuyers') return `${formatNumber(cards.buyers)} "hesabat alan" içindən · ${formatShare(cards.repeatBuyers, cards.buyers)}`
  return `Cəhd edən ${formatNumber(tried)} istifadəçinin ${formatShare(cards[id], tried)}-i`
}

function UserCard({ card, cards, onDrill }) {
  const look = USER_CARD_LOOK[card.id]
  const value = cards[card.id]
  const body = (
    <>
      <KpiHead icon={look.icon} tone={look.tone} value={formatNumber(value)} valueAttr={String(value)} label={card.label} caption={card.description} />
      <p className="mt-3 border-t border-border pt-2 text-caption font-medium text-text-primary" data-relation={card.id}>
        {userRelation(card.id, cards)}
      </p>
    </>
  )
  return (
    <div className={KPI_CARD_CLASS} data-card={card.id}>
      <KpiWatermark />
      {onDrill && value > 0 ? (
        <button type="button" onClick={() => onDrill({ cardId: card.id })} aria-label={`${card.label}: ${formatNumber(value)} — siyahını aç`} className="-m-2 rounded-xl p-2 text-left hover:bg-neutral-bg/60">
          {body}
        </button>
      ) : (
        body
      )}
    </div>
  )
}

/** Last 12 months: each month's attempts (Uğurlu / Uğursuz columns, packages stacked). */
function MonthlyAttempts({ query, refreshToken, onDrill }) {
  const service = useAnalyticsService()
  const { dataset, asOf } = query
  const load = useMemo(() => () => service.getAutoReportMonthly({ dataset, asOf }), [service, dataset, asOf])
  const q = useQuery(load, refreshToken)
  const months = q.result?.data?.months
  const data = months ? autoReportMonthlyData(months) : null
  const range = data?.months.length ? `${data.titles[0]} – ${data.titles.at(-1)}` : monthLabel(asOf.slice(0, 7))
  return (
    <MonthlyCard
      id="autoReport-monthly"
      wide
      title={AUTO_REPORT_CHARTS.monthly.title}
      period={`Hər ay: həmin ay edilən ödəniş cəhdləri — uğurlu / uğursuz, paketə görə · ${range}`}
      state={stateOf(q)}
      data={data}
      onRetry={q.refresh}
      onDrill={onDrill}
    />
  )
}

/** The days of one month (picker: the monthly chart's months; default the as-of month). */
function DailyAttempts({ query, refreshToken, onDrill }) {
  const service = useAnalyticsService()
  const pickerId = useId()
  const { dataset, asOf } = query
  const [month, setMonth] = useState(null)
  const load = useMemo(() => () => service.getAutoReportDaily({ dataset, asOf, ...(month ? { month } : {}) }), [service, dataset, asOf, month])
  const q = useQuery(load, refreshToken)
  const result = q.result?.data
  const data = result ? autoReportDailyData(result.days) : null
  const shown = result?.month ?? asOf.slice(0, 7)
  const picker = result?.months?.length ? (
    <span className="inline-flex items-center gap-2">
      <label htmlFor={pickerId} className="text-caption text-text-secondary">
        Ay
      </label>
      <select id={pickerId} value={shown} onChange={(e) => setMonth(e.target.value)} className="h-8 rounded-[var(--radius-control)] border border-border bg-card px-2 text-caption">
        {result.months.map((m) => (
          <option key={m} value={m}>
            {monthLabel(m)}
          </option>
        ))}
      </select>
    </span>
  ) : null
  return (
    <MonthlyCard
      id="autoReport-daily"
      wide
      title={AUTO_REPORT_CHARTS.daily.title}
      period={`Hər gün: həmin gün edilən ödəniş cəhdləri — uğurlu / uğursuz, paketə görə · ${monthLabel(shown)}`}
      state={stateOf(q)}
      data={data}
      onRetry={q.refresh}
      onDrill={onDrill}
      actions={picker}
      pickerLabel="gün"
    />
  )
}
