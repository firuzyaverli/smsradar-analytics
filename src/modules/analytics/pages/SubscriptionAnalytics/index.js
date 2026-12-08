import { CircleCheck, History, LogOut, RotateCcw, UserRound, UserX, Users } from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { LIFECYCLE_CATEGORY_COLORS } from '../../charts/palette'
import { DateInput, ErrorState, KPI_CARD_CLASS, KpiHead, KpiWatermark, LoadingGate, LoadingSkeleton, PageHeader, RefreshButton, UnavailableState } from '../../components'
import { useServiceQuery } from '../../hooks/useServiceQuery'
import { useUrlFilters } from '../../hooks/useUrlFilters'
import { usePermission } from '../../permissions'
import {
  LIFECYCLE_CARDS,
  LIFECYCLE_CHARTS,
  LIFECYCLE_DATASET,
  lifecycleTextsOf,
} from '../../registry/lifecycleMetrics'
import { AUTO_REPORT_SERVICE, AUTO_REPORT_TITLE } from '../../registry/autoReportMetrics'
import { SERVICE_LABELS } from '../../registry/labels'
import { useAnalyticsService } from '../../services/ServiceContext'
import { formatDisplayDate, formatDisplayDateTime } from '../../utils/dates'
import { formatNumber } from '../../utils/format'
import { AutoReportContent } from './AutoReportContent'
import { AutoReportDrawer } from './AutoReportDrawer'
import { LifecycleDrawer } from './LifecycleDrawer'
import { MonthlyCard } from './MonthlyCard'
import {
  cardRelationOf,
  chartTrendData,
  formatShare,
  isShown,
  LIFECYCLE_AS_OF_MAX,
  LIFECYCLE_AS_OF_MIN,
  LIFECYCLE_PAGE_SERVICES,
  lifecycleQueryOf,
  monthLabel,
} from './model'

const TITLE = 'Abunəlik analitikası'

/** Tab labels: the subscription services + Avto hesabat (one-time reports, its own content). */
const TAB_LABELS = { ...SERVICE_LABELS, [AUTO_REPORT_SERVICE]: AUTO_REPORT_TITLE }

export const LIFECYCLE_UNAVAILABLE_MESSAGE =
  'Abunəlik analitikasının hesablanması üçün istifadəçilərin tarixi abunəlik məlumatları tələb olunur.'

const CARD_LOOK = {
  active: { icon: CircleCheck, tone: 'teal' },
  everUsed: { icon: Users, tone: 'blue' },
  former: { icon: LogOut, tone: 'red' },
  neverSubscribed: { icon: UserX, tone: 'violet' },
  singlePeriodInactive: { icon: History, tone: 'orange' },
  returningActive: { icon: RotateCcw, tone: 'amber' },
}

/**
 * Month-flow charts in page order and what each month's column counts (shown under the title),
 * worded for the service's row: users (Premium / İmtahan) or subscriptions (Avtomobil / Vəsiqələr).
 */
const CHARTS = [
  {
    id: 'monthlyFlow',
    wide: true,
    note: {
      USER: 'Hər ay: qeydiyyatdan keçən, aktiv olan (yeni / qayıdan), deaktiv olan (səbəbə görə)',
      SUBSCRIPTION: 'Hər ay: yeni əlavə olunan abunəlik, aktiv olan (ilk dəfə / yenidən), deaktiv olan (səbəbə görə)',
    },
  },
  {
    id: 'frequencyFlow',
    wide: true,
    note: {
      USER: 'Hər ay deaktiv olanlar — o vaxtadək neçə dəfə istifadə edib',
      SUBSCRIPTION: 'Hər ay deaktiv olan abunəliklər — o vaxtadək neçə dəfə aktiv olub',
    },
  },
]

/** Query state: keeps the previous result while reloading (stable layout). */
function useLifecycleQuery(load, refreshToken) {
  const { state, refresh } = useServiceQuery(load, refreshToken)
  const result = state.status === 'success' ? state.data : state.status === 'loading' ? state.previous : undefined
  return { result, error: state.status === 'error', loading: state.status === 'loading', refresh }
}

export function SubscriptionAnalyticsPage() {
  const service = useAnalyticsService()
  const { filters, setFilters } = useUrlFilters('lifecycle')
  const canDrill = usePermission('analytics.view_details')
  const query = lifecycleQueryOf(filters)
  const { dataset, service: svc, asOf, population } = query
  const texts = lifecycleTextsOf(svc)
  const [refreshToken, setRefreshToken] = useState(0)
  const [drill, setDrill] = useState(null)
  const tabRefs = useRef([])

  const isAutoReport = svc === AUTO_REPORT_SERVICE
  const loadSummary = useMemo(
    () => () =>
      svc === AUTO_REPORT_SERVICE ? service.getAutoReportSummary({ dataset, asOf }) : service.getLifecycleSummary({ dataset, service: svc, asOf, population }),
    [service, dataset, svc, asOf, population],
  )
  const summary = useLifecycleQuery(loadSummary, refreshToken)
  const onRefresh = () => setRefreshToken((t) => t + 1)
  const openDrill = useCallback((d) => setDrill({ ...d, query: { dataset, service: svc, asOf, population } }), [dataset, svc, asOf, population])

  if (dataset !== LIFECYCLE_DATASET) {
    return (
      <>
        <PageHeader title={TITLE} />
        <UnavailableState title={LIFECYCLE_UNAVAILABLE_MESSAGE} description="Excel məlumatlarında istifadəçilərin abunəlik tarixçəsi yoxdur. Demo məlumat bu mənbəyə əvəz kimi göstərilmir." />
      </>
    )
  }

  const selectTab = (value) => setFilters({ service: value === 'PREMIUM' ? undefined : value })
  const onTabKey = (e, i) => {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!delta) return
    e.preventDefault()
    const next = (i + delta + LIFECYCLE_PAGE_SERVICES.length) % LIFECYCLE_PAGE_SERVICES.length
    tabRefs.current[next]?.focus()
    selectTab(LIFECYCLE_PAGE_SERVICES[next])
  }

  const toolbar = (
    <>
      <div className="flex items-center gap-2">
        <span className="text-caption text-text-secondary">Vəziyyət tarixi</span>
        <DateInput
          label="Vəziyyət tarixi"
          value={asOf}
          min={LIFECYCLE_AS_OF_MIN}
          max={LIFECYCLE_AS_OF_MAX}
          fallback={LIFECYCLE_AS_OF_MAX}
          onChange={(d) => setFilters({ asOf: d === LIFECYCLE_AS_OF_MAX ? undefined : d })}
        />
      </div>
      <RefreshButton onRefresh={onRefresh} loading={summary.loading} />
    </>
  )

  // While a tab switch reloads, the previous result may be the other kind (lifecycle ↔ Avto hesabat): not shown.
  const result = summary.result?.data && ('segments' in summary.result.data) === isAutoReport ? undefined : summary.result
  const generatedAt = result?.generatedAt

  return (
    <>
      <PageHeader
        title={TITLE}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-caption">
              Bütün panellərlə eyni istifadəçi bazası · tarixçə {formatDisplayDate(LIFECYCLE_AS_OF_MIN)} – {formatDisplayDate(LIFECYCLE_AS_OF_MAX)}
            </span>
            {generatedAt && <span className="text-caption">Son yenilənmə: {formatDisplayDateTime(generatedAt)}</span>}
          </span>
        }
        actions={toolbar}
      />

      <div role="tablist" aria-label="Xidmət" className="flex flex-wrap gap-1 border-b border-border">
        {LIFECYCLE_PAGE_SERVICES.map((value, i) => {
          const selected = value === svc
          return (
            <button
              key={value}
              ref={(el) => {
                tabRefs.current[i] = el
              }}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onKeyDown={(e) => onTabKey(e, i)}
              onClick={() => selectTab(value)}
              className={`-mb-px border-b-2 px-4 py-2 text-body ${selected ? 'border-primary font-semibold text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'}`}
            >
              {TAB_LABELS[value]}
            </button>
          )
        })}
      </div>

      {/* Service tab switch: one loader until the summary, indicators and charts of the tab are all loaded. */}
      <LoadingGate gateKey={svc} busy={summary.loading} className="flex flex-col gap-[var(--layout-gap)]">
        {summary.error ? (
          <ErrorState onRetry={summary.refresh} />
        ) : !result ? (
          <LoadingSkeleton rows={4} />
        ) : result.availability === 'UNAVAILABLE' ? (
          <UnavailableState title="Seçilmiş parametrlər üzrə hesablama mümkün deyil" />
        ) : isAutoReport ? (
          <AutoReportContent result={result} query={query} refreshToken={refreshToken} canDrill={canDrill} onDrill={openDrill} />
        ) : (
          <>
            <p className="-mt-2 text-caption text-text-secondary">
              {SERVICE_LABELS[svc]} · {formatDisplayDate(asOf)} günün sonu (Bakı vaxtı) · {texts.populations[population]}:{' '}
              {formatNumber(result.data.total)} {texts.noun}.
              {texts.unit === 'SUBSCRIPTION' ? ' Hər abunəlik ayrıca sayılır (bir istifadəçinin bir neçə abunəliyi ola bilər).' : ''}
              {canDrill ? ' Siyahını görmək üçün karta və ya qrafikdəki sütuna klikləyin.' : ''}
            </p>
            <TotalCard data={result.data} texts={texts} canDrill={canDrill} onDrill={openDrill} />
            <p className="-mb-2 text-caption text-text-secondary">
              Aşağıdakı kartlar ayrı qruplar deyil, bir-birinin içindədir — ona görə toplanmır. Ümumi sayı yalnız yuxarıdakı üç hissə təşkil edir.
            </p>
            <section aria-label="Abunəlik kartları" className="grid grid-cols-1 gap-[var(--layout-gap)] sm:grid-cols-2 xl:grid-cols-3">
              {LIFECYCLE_CARDS.map((card) => (
                <LifecycleCard
                  key={card.id}
                  card={card}
                  text={texts.cards[card.id]}
                  value={result.data.cards[card.id]}
                  relation={cardRelationOf(card.id, result.data.cards, result.data.total, texts)}
                  canDrill={canDrill}
                  onOpen={() => openDrill({ cardId: card.id })}
                />
              ))}
            </section>
            <section aria-label="Abunəlik qrafikləri" className="grid grid-cols-1 gap-[var(--layout-gap)] xl:grid-cols-2">
              <div className="min-w-0 xl:col-span-2">
                <CumulativeIndicators query={query} refreshToken={refreshToken} onDrill={canDrill ? openDrill : null} />
              </div>
              {CHARTS.map((c) => (
                <LifecycleChart key={c.id} def={c} query={query} refreshToken={refreshToken} onDrill={canDrill ? openDrill : null} />
              ))}
            </section>
          </>
        )}
      </LoadingGate>

      {drill && (drill.query.service === AUTO_REPORT_SERVICE ? <AutoReportDrawer drill={drill} onClose={() => setDrill(null)} /> : <LifecycleDrawer drill={drill} onClose={() => setDrill(null)} />)}
    </>
  )
}

/** Total breakdown order: every row is in exactly one segment (sum = total). */
const TOTAL_SEGMENTS = ['ACTIVE', 'FORMER', 'NEVER_SUBSCRIBED', 'UNKNOWN']

/**
 * "Ümumi istifadəçilər" / "Ümumi abunəliklər": the population total and how it splits — active /
 * former / never active (sum = total). "Naməlum" is listed only when it is not empty.
 */
function TotalCard({ data, texts, canDrill, onDrill }) {
  const { total, segments, population } = data
  const rowClass = 'flex w-full items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border px-3 py-2 text-left'
  const row = (key, label, note, count, dot, action, actionLabel) => {
    const content = (
      <>
        <span className="flex min-w-0 items-start gap-2">
          {dot && <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: dot }} aria-hidden="true" />}
          <span className="min-w-0">
            <span className="block text-body text-text-primary">{label}</span>
            <span className="block text-caption text-text-secondary">{note}</span>
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-section-title font-bold tabular-nums text-text-primary" data-value={count}>
            {formatNumber(count)}
          </span>
          <span className="block text-caption text-text-secondary">{formatShare(count, total)}</span>
        </span>
      </>
    )
    return (
      <li key={key} data-total-part={key}>
        {action && count > 0 ? (
          <button type="button" onClick={action} aria-label={actionLabel} className={`${rowClass} hover:bg-neutral-bg`}>
            {content}
          </button>
        ) : (
          <div className={rowClass}>{content}</div>
        )}
      </li>
    )
  }
  return (
    <section aria-label={texts.total.label} className={KPI_CARD_CLASS} data-card="total">
      <KpiWatermark />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="lg:w-64 lg:shrink-0">
          {canDrill && total > 0 ? (
            <button
              type="button"
              onClick={() => onDrill({ cardId: 'total' })}
              aria-label={`${texts.total.label}: ${formatNumber(total)} — siyahını aç`}
              className="-m-2 rounded-xl p-2 text-left hover:bg-neutral-bg/60"
            >
              <KpiHead icon={UserRound} tone="blue" value={formatNumber(total)} valueAttr={String(total)} label={texts.total.label} caption={texts.populations[population]} />
            </button>
          ) : (
            <KpiHead icon={UserRound} tone="blue" value={formatNumber(total)} valueAttr={String(total)} label={texts.total.label} caption={texts.populations[population]} />
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div>
            <h2 className="mb-2 text-caption font-semibold text-text-secondary">Ümumi saydan</h2>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {TOTAL_SEGMENTS.filter((id) => isShown({ id, count: segments[id] ?? 0 })).map((id) =>
                row(
                  id,
                  texts.segments[id],
                  texts.segmentNotes[id],
                  segments[id] ?? 0,
                  LIFECYCLE_CATEGORY_COLORS.userBase[id],
                  canDrill ? () => onDrill({ chartId: 'userBase', categoryId: id }) : null,
                  `${texts.segments[id]}: ${formatNumber(segments[id] ?? 0)} — siyahını aç`,
                ),
              )}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}

function LifecycleCard({ card, text, value, relation, canDrill, onOpen }) {
  const look = CARD_LOOK[card.id]
  const notApplicable = value.availability === 'NOT_APPLICABLE'
  const clickable = canDrill && !notApplicable && value.value > 0
  const head = (
    <KpiHead
      icon={look.icon}
      tone={look.tone}
      value={notApplicable ? '—' : formatNumber(value.value)}
      valueAttr={notApplicable ? 'not-applicable' : String(value.value)}
      label={text.label}
      caption={notApplicable ? 'Bu populyasiyada tətbiq edilmir' : text.description}
    />
  )
  const body = (
    <>
      {head}
      {!notApplicable && relation && (
        <p className="mt-3 border-t border-border pt-2 text-caption font-medium text-text-primary" data-relation={card.id}>
          {relation}
        </p>
      )}
    </>
  )
  return (
    <div className={KPI_CARD_CLASS} data-card={card.id}>
      <KpiWatermark />
      {clickable ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={`${text.label}: ${formatNumber(value.value)} — siyahını aç`}
          className="-m-2 rounded-xl p-2 text-left hover:bg-neutral-bg/60"
        >
          {body}
        </button>
      ) : (
        body
      )}
    </div>
  )
}

const stateOf = (q) => (q.error ? 'ERROR' : !q.result ? 'LOADING' : q.result.availability === 'UNAVAILABLE' ? 'UNAVAILABLE' : 'SUCCESS')

/**
 * A month-flow chart (last 12 months): per month one column per group (Aktiv olan / Deaktiv olan
 * …), its categories stacked. Hover = that month's figures of this chart; a segment click — or
 * the month picker + chips below — opens that month's list.
 */
function LifecycleChart({ def, query, refreshToken, onDrill, children }) {
  const service = useAnalyticsService()
  const { dataset, service: svc, asOf, population } = query
  const load = useMemo(
    () => () => service.getChartTrend({ dataset, service: svc, asOf, population, chartId: def.id }),
    [service, def.id, dataset, svc, asOf, population],
  )
  const q = useLifecycleQuery(load, refreshToken)
  const months = q.result?.data?.months
  const texts = lifecycleTextsOf(svc)
  const data = months ? chartTrendData(def.id, months, texts) : null
  const title = texts.chartTitles[def.id] ?? LIFECYCLE_CHARTS[def.id].title
  return (
    <MonthlyCard id={def.id} wide={def.wide} title={title} period={periodOf(def.note[texts.unit], data, asOf)} state={stateOf(q)} data={data} onRetry={q.refresh} onDrill={onDrill}>
      {children}
    </MonthlyCard>
  )
}

/** "<what is counted> · Yanvar 2026 – Dekabr 2026". */
const periodOf = (note, data, asOf) => `${note} · ${data?.months.length ? `${data.titles[0]} – ${data.titles.at(-1)}` : monthLabel(asOf.slice(0, 7))}`

/** Cumulative indicators by first activation (overlapping; last 12 m + older + unknown = active; empty unknown hidden). */
function CumulativeIndicators({ query, refreshToken, onDrill }) {
  const service = useAnalyticsService()
  const { dataset, service: svc, asOf, population } = query
  const load = useMemo(
    () => () => service.getCumulativeActivationMetrics({ dataset, service: svc, asOf, population }),
    [service, dataset, svc, asOf, population],
  )
  const q = useLifecycleQuery(load, refreshToken)
  if (q.error) return <ErrorState onRetry={q.refresh} />
  if (!q.result?.data) return <LoadingSkeleton rows={1} />
  const { buckets } = q.result.data
  const texts = lifecycleTextsOf(svc)
  return (
    <section aria-label={LIFECYCLE_CHARTS.cumulative.title} className="rounded-[var(--radius-card)] border border-border bg-card p-[var(--layout-card-padding)] shadow-[var(--shadow-card)]">
      <h3 className="text-body font-semibold text-text-primary">{LIFECYCLE_CHARTS.cumulative.title}</h3>
      <p className="mb-3 text-caption text-text-secondary">
        Hazırda aktiv olanlar, ilk aktivləşmə tarixinə görə. Göstəricilər üst-üstə düşür: "Son 12 ay" + "1 il və daha əvvəl" = {texts.cards.active.label.toLocaleLowerCase('az')}.
      </p>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {buckets.filter(isShown).map((b) => {
          const body = (
            <>
              <span className="block text-caption text-text-secondary">{b.label}</span>
              <span className="block text-section-title font-bold tabular-nums text-text-primary" data-value={b.count}>
                {formatNumber(b.count)}
              </span>
            </>
          )
          return (
            <li key={b.id} data-indicator={b.id}>
              {onDrill && b.count > 0 ? (
                <button
                  type="button"
                  onClick={() => onDrill({ chartId: 'cumulative', categoryId: b.id })}
                  aria-label={`${b.label}: ${formatNumber(b.count)} — siyahını aç`}
                  className="w-full rounded-[var(--radius-control)] border border-border px-3 py-2 text-left hover:bg-neutral-bg"
                >
                  {body}
                </button>
              ) : (
                <div className="rounded-[var(--radius-control)] border border-border px-3 py-2">{body}</div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
