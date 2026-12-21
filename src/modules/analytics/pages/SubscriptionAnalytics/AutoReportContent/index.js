import { Package, UserPlus, UserRound } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { KPI_CARD_CLASS, KpiHead } from '../../../components'
import { LIFECYCLE_CATEGORY_COLORS, ordinalColors } from '../../../charts/palette'
import { useServiceQuery } from '../../../hooks/useServiceQuery'
import { AUTO_REPORT_CHARTS, autoReportCardById } from '../../../registry/autoReportMetrics'
import { useAnalyticsService } from '../../../services/ServiceContext'
import { formatDisplayDate, liveMomentLabel } from '../../../utils/dates'
import { formatNumber } from '../../../utils/format'
import { autoReportDailyData, autoReportMonthlyData } from '../autoReportModel'
import { formatShare, monthLabel } from '../model'
import { MonthlyCard } from '../MonthlyCard'
import { breakdownRow, ClickableHead, TreeCard, wholeCardClick } from '../TreeCard'

/**
 * Avto hesabat tab: a one-time paid report on a car's history (3 AZN / 6 AZN) — not a
 * subscription, so there is no active / former / returning here. Everything counts payment
 * attempts up to the as-of date: Uğurlu (sold reports) / Uğursuz, by package, by month and by day;
 * the user cards count who bought. Every number opens its list (same predicate as the count).
 */

const [, SUCCESS_DARK] = ordinalColors(2, 'blue')
const [, FAILED_DOT] = ordinalColors(2, 'orange')
const [FAILED_LIGHT, FAILED_MID] = ordinalColors(3, 'orange')
const [AZN3_DOT, BOTH_DOT, AZN6_DOT] = ordinalColors(3, 'blue')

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
  const service = useAnalyticsService()
  const moment = liveMomentLabel(query.asOf, result.generatedAt, service.isLive) ?? `${formatDisplayDate(query.asOf)} günün sonu`
  return (
    <>
      <p className="-mt-2 text-caption text-text-secondary">
        Avto hesabat · {moment} (Bakı vaxtı). Abunəlik deyil, birdəfəlik ödənişdir: istifadəçi maşının
        tarixçəsini yoxlamaq üçün 3 AZN və ya 6 AZN ödəyir. Kartlar istifadəçiləri sayır (hər adam bir dəfə), qrafiklər isə ödəniş cəhdlərini.
        {canDrill ? ' Siyahını görmək üçün karta və ya qrafikdəki sütuna klikləyin.' : ''}
      </p>
      <UsersTreeCard cards={cards} onDrill={drill} />
      <TriedByPackageCard cards={cards} onDrill={drill} />
      <section aria-label="Avto hesabat qrafikləri" className="grid grid-cols-1 gap-[var(--layout-gap)]">
        <MonthlyAttempts query={query} refreshToken={refreshToken} onDrill={drill} />
        <DailyAttempts query={query} refreshToken={refreshToken} onDrill={drill} />
      </section>
    </>
  )
}

/**
 * Like Premium (user, 10.12.2026): all users (= the Ümumi panel) → never tried + tried; tried =
 * bought at least one report + tried but never bought. Every number opens its list.
 */
function UsersTreeCard({ cards, onDrill }) {
  const item = (id, extra = {}) => {
    const card = autoReportCardById(id)
    return { id, label: card.label, note: card.description, count: cards[id], drill: { cardId: id }, attrs: { 'data-card': id }, ...extra }
  }
  const repeat = autoReportCardById('repeatBuyers')
  const repeatText = (
    <>
      {repeat.label}:{' '}
      <span className="font-semibold tabular-nums text-text-primary" data-value={cards.repeatBuyers}>
        {formatNumber(cards.repeatBuyers)}
      </span>{' '}
      ({formatShare(cards.repeatBuyers, cards.buyers)} hesabat alanlardan)
    </>
  )
  const footer = (
    <span data-card="repeatBuyers">
      {onDrill && cards.repeatBuyers > 0 ? (
        <button type="button" onClick={() => onDrill({ cardId: 'repeatBuyers' })} aria-label={`${repeat.label}: ${formatNumber(cards.repeatBuyers)} — siyahını aç`} className="text-left underline-offset-2 hover:underline">
          {repeatText}
        </button>
      ) : (
        repeatText
      )}
    </span>
  )
  return (
    <TreeCard
      dataCard="users"
      heading="Ümumi saydan"
      head={{ icon: UserRound, tone: 'blue', label: 'Ümumi istifadəçilər', caption: 'Bütün istifadəçilər', count: cards.users, drill: { cardId: 'users' } }}
      leaves={[item('neverTried', { dot: LIFECYCLE_CATEGORY_COLORS.userBase.NEVER_SUBSCRIBED })]}
      group={{
        ...item('tried'),
        icon: UserPlus,
        note: 'ən azı bir ödəniş cəhdi · aşağıda nəticəsi',
        parts: [item('buyers', { dot: SUCCESS_DARK }), item('failedOnly', { dot: FAILED_DOT })],
        footer,
      }}
      canDrill={Boolean(onDrill)}
      onDrill={onDrill}
    />
  )
}

/**
 * Everyone who tried (the same people as above) by package (user, 10.12.2026): Hesabat alanlar =
 * only 3 AZN + only 6 AZN + both (bought); Ala bilməyənlər = the same by the package they tried.
 * Every number opens its list.
 */
function TriedByPackageCard({ cards, onDrill }) {
  const action = (id) => (onDrill && cards[id] > 0 ? () => onDrill({ cardId: id }) : null)
  const column = (groupId, title, ids, dots) => (
    <div className="min-w-0 flex-1" data-package-group={groupId}>
      <h2 className="mb-2 flex items-baseline justify-between gap-2 text-caption font-semibold text-text-secondary">
        <span>{title}</span>
        <span className="tabular-nums text-text-primary" data-value={cards[groupId]}>
          {formatNumber(cards[groupId])}
        </span>
      </h2>
      <ul className="grid grid-cols-1 gap-2">
        {ids.map((id, k) => {
          const card = autoReportCardById(id)
          return breakdownRow({
            key: id,
            label: card.label,
            note: card.description,
            count: cards[id],
            total: cards[groupId],
            dot: dots[k],
            action: action(id),
            actionLabel: `${title} — ${card.label}: ${formatNumber(cards[id])} — siyahını aç`,
            attrs: { 'data-card': id },
          })
        })}
      </ul>
    </div>
  )
  const headAction = action('tried')
  const head = <KpiHead icon={Package} tone="blue" value={formatNumber(cards.tried)} valueAttr={String(cards.tried)} label="Cəhd edənlər — paketə görə" caption="Yuxarıdakı cəhd edənlər: aldıqları və ya ala bilmədikləri paket" />
  return (
    <section aria-label="Cəhd edənlər — paketə görə" className={`${KPI_CARD_CLASS} ${headAction ? 'cursor-pointer' : ''}`} data-card="triedByPackage" {...wholeCardClick(headAction)}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="lg:w-64 lg:shrink-0">
          {headAction ? (
            <button type="button" onClick={headAction} aria-label={`Cəhd edənlər: ${formatNumber(cards.tried)} — siyahını aç`} className="-m-2 block w-[calc(100%+1rem)] rounded-xl p-2 text-left hover:bg-neutral-bg/60">
              <ClickableHead>{head}</ClickableHead>
            </button>
          ) : (
            head
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-col gap-3 lg:flex-row">
            {column('buyers', 'Hesabat alanlar', ['buyersAzn3Only', 'buyersAzn6Only', 'buyersBoth'], [AZN3_DOT, AZN6_DOT, BOTH_DOT])}
            {column('failedOnly', 'Ala bilməyənlər (cəhd etdiyi paket)', ['failedAzn3Only', 'failedAzn6Only', 'failedBoth'], [FAILED_LIGHT, FAILED_DOT, FAILED_MID])}
          </div>
          <p className="px-1 text-caption text-text-secondary">
            Faiz — öz sütununa görə. Hər sütunda üçünün cəmi = sütunun sayı; iki sütunun cəmi = cəhd edənlər ({formatNumber(cards.tried)}).
          </p>
        </div>
      </div>
    </section>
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
