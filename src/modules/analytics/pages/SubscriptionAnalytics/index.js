import { History, UserPlus, UserRound } from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { LIFECYCLE_UNKNOWN_COLOR, ordinalColors } from '../../charts/palette'
import { DateInput, ErrorState, LoadingGate, LoadingSkeleton, PageHeader, RefreshButton, UnavailableState } from '../../components'
import { useServiceQuery } from '../../hooks/useServiceQuery'
import { useUrlFilters } from '../../hooks/useUrlFilters'
import { usePermission } from '../../permissions'
import {
  LIFECYCLE_CHARTS,
  LIFECYCLE_DATASET,
  lifecycleTextsOf,
  HISTORY_PARTS,
  SUBSCRIBED_CARD,
  SUBSCRIBED_PARTS,
} from '../../registry/lifecycleMetrics'
import { AUTO_REPORT_SERVICE, AUTO_REPORT_TITLE } from '../../registry/autoReportMetrics'
import { SERVICE_LABELS } from '../../registry/labels'
import { useAnalyticsService } from '../../services/ServiceContext'
import { formatDisplayDate, formatDisplayDateTime, liveMomentLabel } from '../../utils/dates'
import { formatNumber } from '../../utils/format'
import { AutoReportContent } from './AutoReportContent'
import { TreeCard } from './TreeCard'
import { AutoReportDrawer } from './AutoReportDrawer'
import { LifecycleDrawer } from './LifecycleDrawer'
import { MonthlyCard } from './MonthlyCard'
import {
  chartTrendData,
  deletedNotActiveLabel,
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

/**
 * Premium only (user, 09.12.2026): are the subscribers old users or newly registered? Two views of
 * the same split by time since registration — Aktiv + Balans yoxdur (default) and Aktiv only.
 */
const TENURE_SERVICES = ['PREMIUM']
const TENURE_VIEWS = [
  {
    id: 'OPEN',
    chartId: 'registrationTenureFlow',
    label: 'Aktiv + Balans yoxdur',
    note: 'Hər ayın sonunda abunəliyi Aktiv və ya Balans yoxdur olanlar — o vaxtadək bazada nə qədər müddətdir (qeydiyyatdan bəri)',
  },
  {
    id: 'ACTIVE',
    chartId: 'registrationTenureActiveFlow',
    label: 'Aktiv',
    note: 'Hər ayın sonunda aktiv olanlar — o vaxtadək bazada nə qədər müddətdir (qeydiyyatdan bəri)',
  },
]
const TENURE_TITLE = 'Qeydiyyatdan bəri keçən müddət'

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
  const [dateError, setDateError] = useState(null)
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
          onInvalid={setDateError}
        />
      </div>
      <RefreshButton onRefresh={onRefresh} loading={summary.loading} />
      {dateError && (
        // a line of its own in the header: it covers nothing and never widens the toolbar (17.12.2026)
        <p role="alert" className="w-0 min-w-full text-caption text-error-text xl:text-right" data-date-error>
          {dateError}
        </p>
      )}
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
              {SERVICE_LABELS[svc]} · {liveMomentLabel(asOf, result.generatedAt, service.isLive) ?? `${formatDisplayDate(asOf)} günün sonu`} (Bakı vaxtı) · {texts.populations[population]}:{' '}
              {formatNumber(result.data.total)} {texts.noun}.
              {texts.unit === 'SUBSCRIPTION' ? ' Hər abunəlik ayrıca sayılır (bir istifadəçinin bir neçə abunəliyi ola bilər).' : ''}
              {/* bug 15: why Avtomobillər differs from the other tabs */}
              {svc === 'VEHICLES'
                ? ' Avtomobillərdə "Deaktiv edib" statusu yoxdur: istifadəçinin və ya adminin deaktiv etdiyi maşın real bazadan silinir: Ümumi-yə daxil deyil, ayrıca "Silinən" kimi göstərilir (Ümumi panel kimi). Ona görə "Abunəsi olanlar" hazırda bazada ən azı bir maşını olan istifadəçilərdir; silinmiş maşınlar yalnız aylıq qrafiklərdə, mövcud olduqları aylarda görünür ("İstifadəçi silib" / "Admin / call center silib" — silindikləri ayda).'
                : ''}
              {canDrill ? ' Siyahını görmək üçün karta və ya qrafikdəki sütuna klikləyin.' : ''}
            </p>
            {/* The same two trees on every tab (user, 09.12.2026): the last status (= the Ümumi panel) and the history. */}
            {result.data.subscribed && (
              <>
                <StatusTreeCard data={result.data} texts={texts} service={svc} canDrill={canDrill} onDrill={openDrill} />
                <HistoryTreeCard data={result.data} texts={texts} canDrill={canDrill} onDrill={openDrill} />
              </>
            )}
            <section aria-label="Abunəlik qrafikləri" className="grid grid-cols-1 gap-[var(--layout-gap)] xl:grid-cols-2">
              <div className="min-w-0 xl:col-span-2">
                <CumulativeIndicators query={query} refreshToken={refreshToken} onDrill={canDrill ? openDrill : null} />
              </div>
              {CHARTS.map((c) => (
                <LifecycleChart key={c.id} def={c} query={query} refreshToken={refreshToken} onDrill={canDrill ? openDrill : null} />
              ))}
              {TENURE_SERVICES.includes(svc) && <RegistrationTenure query={query} refreshToken={refreshToken} onDrill={canDrill ? openDrill : null} />}
            </section>
          </>
        )}
      </LoadingGate>

      {drill && (drill.query.service === AUTO_REPORT_SERVICE ? <AutoReportDrawer drill={drill} onClose={() => setDrill(null)} /> : <LifecycleDrawer drill={drill} onClose={() => setDrill(null)} />)}
    </>
  )
}

/**
 * Status tree (every tab, user 09.12.2026) — the same counts as the Ümumi panel, Ümumi
 * statistika and Abunəliklər, by the last status:
 * - Premium / İmtahan (users): Ümumi istifadəçilər = Heç vaxt qoşulmayıb + Qoşulanlar;
 *   Qoşulanlar = Aktiv + Balans yoxdur + Deaktiv edib.
 * - Avtomobillər / Vəsiqələr (subscriptions): Ümumi abunəliklər = Aktiv + Balans yoxdur (+ Deaktiv
 *   edib on Vəsiqələr; a deleted vehicle is gone from the real DB).
 * "Aktiv" is the "Hazırda aktiv" card (data-card="active").
 */
function StatusTreeCard({ data, texts, service, canDrill, onDrill }) {
  const { total, segments, subscribed, open, population } = data
  const parts = SUBSCRIBED_PARTS.filter((p) => !(service === 'VEHICLES' && p.id === 'deactivated')).map((base) => ({ ...base, ...texts.partTexts?.[base.id] })).map((p) => ({
    id: p.id,
    label: p.label,
    note: p.description,
    count: subscribed.parts[p.id] ?? 0,
    drill: { cardId: p.id },
    actionLabel: `${texts.subscribed} — ${p.label}`,
    attrs: p.id === 'active' ? { 'data-card': 'active' } : {},
  }))
  const openLine = (
    <span data-open="active">
      {texts.unit === 'USER' ? 'Faiz — qoşulanlara görə. ' : ''}Aktiv + Balans yoxdur (Ümumi paneldə bu iki sətrin cəmi{service === 'VEHICLES' ? '' : `; Ümumi rəqəmi ${service === 'LICENSES' ? 'Silinəni' : 'Deaktivi'} də sayır`}):{' '}
      <span className="font-semibold tabular-nums text-text-primary" data-value={open.total}>
        {formatNumber(open.total)}
      </span>
    </span>
  )
  const head = { icon: UserRound, tone: 'blue', label: texts.total.label, caption: texts.populations[population], count: total, drill: { cardId: 'total' } }
  // switching tabs: the previous tab's data may still be on screen for a moment
  if (texts.unit === 'SUBSCRIPTION' && !data.users) return null
  if (texts.unit === 'SUBSCRIPTION') {
    // Like Premium (user, 10.12.2026): all users → without / with a subscription → their
    // subscriptions by the last status (= the Ümumi panel's card). Users are not a list here.
    const { users } = data
    return (
      <TreeCard
        dataCard="total"
        heading="Ümumi saydan"
        head={{ icon: UserRound, tone: 'blue', label: 'Ümumi istifadəçilər', caption: 'Bütün istifadəçilər', count: users.total }}
        leaves={[{ id: 'NEVER_SUBSCRIBED', label: texts.owners.none, note: texts.owners.noneNote, count: users.none }]}
        group={{
          id: SUBSCRIBED_CARD.id,
          icon: UserPlus,
          label: texts.owners.label,
          note: texts.owners.note,
          count: users.owners,
          partsTotal: { label: texts.total.label, note: texts.owners.parts, count: subscribed.total, shareText: 'abunəlik', drill: { cardId: SUBSCRIBED_CARD.id } },
          parts,
          footer: openLine,
        }}
        canDrill={canDrill}
        onDrill={onDrill}
      />
    )
  }
  const segment = (id) => ({ id, label: texts.segments[id], note: texts.segmentNotes[id], count: segments[id] ?? 0, drill: { chartId: 'userBase', categoryId: id } })
  return (
    <TreeCard
      dataCard="total"
      heading="Ümumi saydan"
      head={head}
      leaves={[segment('NEVER_SUBSCRIBED'), { ...segment('UNKNOWN'), optional: true }]}
      group={{
        id: SUBSCRIBED_CARD.id,
        icon: UserPlus,
        label: texts.subscribed,
        note: 'ən azı bir dəfə abunə olub · aşağıda son statusu',
        count: subscribed.total,
        drill: { cardId: SUBSCRIBED_CARD.id },
        parts,
        footer: openLine,
      }}
      canDrill={canDrill}
      onDrill={onDrill}
    />
  )
}

/**
 * History tree (every tab, user 09.12.2026): the same subscribed rows as the status tree, by how
 * many times they were Aktiv and whether they are active now. First two = Aktiv above, last three =
 * Balans yoxdur + Deaktiv above (the last one: joined, never Aktiv — user, 12.12.2026).
 */
function HistoryTreeCard({ data, texts, canDrill, onDrill }) {
  const { subscribed, cards } = data
  const value = (id) => cards[id]?.value ?? 0
  const notActive = subscribed.total - subscribed.parts.active
  const user = texts.unit === 'USER'
  return (
    <TreeCard
      dataCard="history"
      heading="Neçə dəfə aktiv olub və indi aktivdirmi"
      head={{
        icon: History,
        tone: 'violet',
        label: `${texts.subscribed} — tarixçə`,
        caption: user ? 'Yuxarıdakı qoşulanlar, bu dəfə tarixçəyə görə' : 'Yuxarıdakı abunəliklər, bu dəfə tarixçəyə görə',
        count: subscribed.total,
        drill: { cardId: SUBSCRIBED_CARD.id },
      }}
      leaves={HISTORY_PARTS.map((p) => ({ ...p, ...texts.historyTexts?.[p.id] })).map((p) => ({ id: p.id, label: p.label, note: p.description, count: value(p.id), drill: { cardId: p.id }, attrs: { 'data-card': p.id } }))}
      footer={`Faiz — ${user ? 'qoşulanlara' : 'abunəliklərə'} görə. İlk ikisinin cəmi = yuxarıdakı Aktiv (${formatNumber(subscribed.parts.active)}), son üçünün cəmi = ${user ? 'Balans yoxdur + Deaktiv edib' : 'aktiv olmayanlar'} (${formatNumber(notActive)}).`}
      canDrill={canDrill}
      onDrill={onDrill}
    />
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
  // Aylıq hərəkət: why "Deaktiv olan" is less than Abunəliklər "Silinən" (user, 10.12.2026).
  const last = months?.at(-1)
  const notActiveNote =
    last && last.deletedNotActive !== undefined
      ? (() => {
          const count = (id) => last.buckets.find((b) => b.id === id)?.count ?? 0
          const stopped = count('USER_CANCELLED') + count('ADMIN_DEACTIVATED')
          const label = deletedNotActiveLabel(texts)
          const panel = texts.unit === 'SUBSCRIPTION' ? 'Silinən' : 'Deaktiv edən'
          const back = last.deactivatedBack ?? 0
          const total = stopped + back + last.deletedNotActive
          // "Deaktiv olan" = every Aktiv → not Aktiv: the user, an admin, or the balance ran out (one word, one meaning — user 12.12.2026)
          const allStopped = last.buckets.filter((b) => !['REGISTERED', 'NEW', 'RETURNING'].includes(b.id)).reduce((n, b) => n + b.count, 0)
          return (
            <p className="text-caption text-text-secondary" data-deleted-not-active={last.deletedNotActive} data-deactivated-back={back}>
              {monthLabel(last.month)}: Aktiv olan − Deaktiv olan = Aktivlərdə dəyişmə. «Deaktiv olan» — {formatNumber(allStopped)} (Aktiv idi, Aktiv olmayan statusa keçdi: istifadəçi,
              admin və ya balans bitib); onlardan istifadəçi + admin — {formatNumber(stopped)}
              {back > 0 ? `; ay içində deaktiv edib, ay sonuna yenə Aktiv olan — ${formatNumber(back)} (yalnız «Aktiv olan»da sayılır)` : ''}. {label} —{' '}
              {formatNumber(last.deletedNotActive)}: artıq Aktiv deyildi, ona görə «Deaktiv olan»a daxil deyil (tooltipdə və cədvəldə ayrıca sətir). Cəmi {formatNumber(total)} = Abunəliklər
              səhifəsində «{panel}».
            </p>
          )
        })()
      : null
  return (
    <MonthlyCard id={def.id} wide={def.wide} title={title} period={periodOf(def.note[texts.unit], data, asOf)} state={stateOf(q)} data={data} onRetry={q.refresh} onDrill={onDrill}>
      {notActiveNote}
      {children}
    </MonthlyCard>
  )
}

/**
 * Qeydiyyatdan bəri keçən müddət (Premium): cards of the as-of date — per tenure group its Aktiv
 * and Aktiv + Balans yoxdur users — and the month-by-month chart with an Aktiv / Aktiv + Balans
 * yoxdur switch. Every number opens its list (the chart category of the as-of month).
 */
function RegistrationTenure({ query, refreshToken, onDrill }) {
  const service = useAnalyticsService()
  const { dataset, service: svc, asOf, population } = query
  const [viewId, setViewId] = useState('OPEN')
  // Both views load at once: the cards show both numbers.
  const loadOpen = useMemo(
    () => () => service.getChartTrend({ dataset, service: svc, asOf, population, chartId: 'registrationTenureFlow' }),
    [service, dataset, svc, asOf, population],
  )
  const loadActive = useMemo(
    () => () => service.getChartTrend({ dataset, service: svc, asOf, population, chartId: 'registrationTenureActiveFlow' }),
    [service, dataset, svc, asOf, population],
  )
  const queries = { OPEN: useLifecycleQuery(loadOpen, refreshToken), ACTIVE: useLifecycleQuery(loadActive, refreshToken) }
  const view = TENURE_VIEWS.find((v) => v.id === viewId)
  const q = queries[viewId]
  const texts = lifecycleTextsOf(svc)
  const months = q.result?.data?.months
  const data = months ? chartTrendData(view.chartId, months, texts) : null

  const toggle = (
    <div role="group" aria-label={`${TENURE_TITLE}: kim sayılır`} className="inline-flex rounded-[var(--radius-control)] border border-border p-0.5">
      {TENURE_VIEWS.map((v) => (
        <button
          key={v.id}
          type="button"
          aria-pressed={v.id === viewId}
          onClick={() => setViewId(v.id)}
          className={`h-7 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-caption ${v.id === viewId ? 'bg-primary font-semibold text-white' : 'text-text-secondary hover:bg-neutral-bg'}`}
        >
          {v.label}
        </button>
      ))}
    </div>
  )

  return (
    <>
      <div className="min-w-0 xl:col-span-2">
        <TenureCards queries={queries} asOf={asOf} onDrill={onDrill} />
      </div>
      <MonthlyCard
        id="registrationTenureFlow"
        wide
        title={TENURE_TITLE}
        period={periodOf(view.note, data, asOf)}
        state={stateOf(q)}
        data={data}
        onRetry={q.refresh}
        onDrill={onDrill}
        actions={toggle}
      />
    </>
  )
}

/** One card per tenure group (as-of date): Aktiv and Aktiv + Balans yoxdur; "Naməlum" only when not empty. */
function TenureCards({ queries, asOf, onDrill }) {
  const error = Object.values(queries).find((q) => q.error)
  if (error) return <ErrorState onRetry={error.refresh} />
  const last = Object.fromEntries(TENURE_VIEWS.map((v) => [v.id, queries[v.id].result?.data?.months?.at(-1)]))
  if (!last.OPEN || !last.ACTIVE) {
    // answered without a month, or failed: the chart card below says it; no endless loading row here
    return TENURE_VIEWS.some((v) => !queries[v.id].result && !queries[v.id].error) ? <LoadingSkeleton rows={1} /> : null
  }
  const countOf = (viewId, id) => last[viewId].buckets.find((b) => b.id === id)?.count ?? 0
  const categories = LIFECYCLE_CHARTS.registrationTenureFlow.categories.filter((c) => isShown({ id: c.id, count: countOf('OPEN', c.id) }))
  const colors = ordinalColors(categories.filter((c) => c.id !== 'UNKNOWN').length, 'blue')
  const totalOf = (viewId) => last[viewId].buckets.reduce((n, b) => n + b.count, 0)
  const value = (view, c) => {
    const count = countOf(view.id, c.id)
    const body = (
      <>
        <span className="text-caption text-text-secondary">{view.label}</span>
        <span className="text-body font-bold tabular-nums text-text-primary" data-value={count}>
          {formatNumber(count)}
        </span>
      </>
    )
    const rowClass = 'flex w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2 py-1 text-left'
    return (
      <li key={view.id} data-view={view.id}>
        {onDrill && count > 0 ? (
          <button
            type="button"
            onClick={() => onDrill({ chartId: view.chartId, categoryId: c.id, mode: last[view.id].month })}
            aria-label={`${c.label} — ${view.label}: ${formatNumber(count)} — siyahını aç`}
            className={`${rowClass} hover:bg-neutral-bg`}
          >
            {body}
          </button>
        ) : (
          <div className={rowClass}>{body}</div>
        )}
      </li>
    )
  }
  return (
    <section aria-label={`${TENURE_TITLE}: ${formatDisplayDate(asOf)} vəziyyəti`} className="rounded-[var(--radius-card)] border border-border bg-card p-[var(--layout-card-padding)] shadow-[var(--shadow-card)]">
      <h3 className="text-body font-semibold text-text-primary">{TENURE_TITLE}</h3>
      <p className="mb-3 text-caption text-text-secondary">
        {formatDisplayDate(asOf)} vəziyyəti: Premium abunəçilər qeydiyyatdan bəri keçən müddətə görə. Cəmi: {formatNumber(totalOf('ACTIVE'))} aktiv ·{' '}
        {formatNumber(totalOf('OPEN'))} Aktiv + Balans yoxdur.
      </p>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {categories.map((c, n) => (
          <li key={c.id} data-tenure={c.id} className="rounded-[var(--radius-control)] border border-border px-2 py-2">
            <span className="mb-1 flex items-center gap-2 px-2 text-body font-semibold text-text-primary">
              <span className="size-2 shrink-0 rounded-full" style={{ background: c.id === 'UNKNOWN' ? LIFECYCLE_UNKNOWN_COLOR : colors[n] }} aria-hidden="true" />
              {c.label}
            </span>
            <ul className="flex flex-col">{TENURE_VIEWS.map((v) => value(v, c))}</ul>
          </li>
        ))}
      </ul>
    </section>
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
