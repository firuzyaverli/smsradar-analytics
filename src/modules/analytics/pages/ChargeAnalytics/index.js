import { ChevronRight, CreditCard, Smartphone, Users, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { MonthlyChart } from '../../charts'
import { monthlyChart, partialMonthNote } from '../../charts/monthly'
import { CHARGE_METHOD_COLORS } from '../../charts/palette'
import { ChartCard, ErrorState, KPI_CARD_CLASS, KpiHead, KpiWatermark, LoadingSkeleton, UnavailableState } from '../../components'
import { useServiceQuery } from '../../hooks/useServiceQuery'
import { useUrlFilters } from '../../hooks/useUrlFilters'
import { usePermission } from '../../permissions'
import { ALL_PAID_SERVICES_LABEL, PAID_SERVICE_LABELS, PAID_SERVICES } from '../../registry/autoReportMetrics'
import { CHARGE_METHODS, isOneOf } from '../../registry/enums'
import { CHARGE_METHOD_LABELS, CHARGE_METHOD_ONLY_LABELS, CHARGE_METHOD_PAYER_LABELS, MESSAGES } from '../../registry/labels'
import { useAnalyticsService } from '../../services/ServiceContext'
import { DEMO_REFERENCE_DATE } from '../../utils/datePresets'
import { formatDisplayRange } from '../../utils/dates'
import { formatNumber, formatShare } from '../../utils/format'
import { serializeFilters } from '../../utils/urlFilters'
import { PageScaffold } from '../PageScaffold'
import { TreeCard } from '../SubscriptionAnalytics/TreeCard'
import { PayersDrawer } from './PayersDrawer'

/**
 * Charge analitikası: how many USERS pay with the SMSRadar virtual balance, the operator balance or
 * the card (user, 21.12.2026: users, not payments or AZN — on the cards and in the chart). Only
 * successful payments count (the money was taken): the subscriptions' charges and, since 21.12.2026,
 * the one-time Avto hesabat payments. Tabs: Hamısı + each service + Avto hesabat. Every number opens
 * its users (PayersDrawer; the list count = the number).
 */
const TABS = [['', 'Hamısı'], ...PAID_SERVICES.map((s) => [s, PAID_SERVICE_LABELS[s]])]
const METHOD_ICONS = { VIRTUAL_BALANCE: Wallet, MOBILE_BALANCE: Smartphone, BANK_CARD: CreditCard }
const METHOD_TONES = { VIRTUAL_BALANCE: 'violet', MOBILE_BALANCE: 'teal', BANK_CARD: 'blue' }

export function ChargeAnalyticsPage() {
  return (
    <PageScaffold page="chargeAnalytics" title="Charge analitikası">
      {(ctx) => <ChargeAnalyticsContent {...ctx} />}
    </PageScaffold>
  )
}

function ChargeAnalyticsContent({ range, dataset, refreshToken }) {
  const service = useAnalyticsService()
  const detailsAllowed = usePermission('analytics.view_details')
  const { filters, setFilters } = useUrlFilters('chargeAnalytics')
  const tab = isOneOf(PAID_SERVICES, filters.service) ? filters.service : ''
  const svc = tab || undefined

  const loadSummary = useMemo(
    () => () => service.getChargeMethodSummary({ dataset, from: range.from, to: range.to, service: svc }),
    [service, dataset, range.from, range.to, svc],
  )
  const loadMonthly = useMemo(() => () => service.getChargeMethodMonthly({ dataset, to: range.to, service: svc }), [service, dataset, range.to, svc])
  const [drill, setDrill] = useState(null)
  const openPayers = (d) => setDrill({ ...d, query: { dataset, from: range.from, to: range.to, service: svc } })
  const summary = useServiceQuery(loadSummary, refreshToken)
  const monthly = useServiceQuery(loadMonthly, refreshToken)

  /** The payments themselves (Uğurlu, the same days and tab), Avto hesabat included. */
  const paymentsLink = { pathname: '/analytics/charges', search: `?${serializeFilters({ dataset, from: range.from, to: range.to, service: svc, status: 'SUCCESS' }).toString()}` }

  const s = summary.state
  const result = s.status === 'success' ? s.data : s.status === 'loading' ? s.previous : undefined
  let body
  if (s.status === 'error') body = <ErrorState onRetry={summary.refresh} />
  else if (!result) body = <LoadingSkeleton rows={3} />
  else if (result.availability === 'UNAVAILABLE' || !result.data) body = <UnavailableState title={dataset === 'imported' ? MESSAGES.metricUnavailableForDataset : MESSAGES.noDataInRange} />
  else body = <Summary data={result.data} tab={tab} range={range} paymentsLink={detailsAllowed ? paymentsLink : null} onDrill={detailsAllowed ? openPayers : null} />

  return (
    <>
      <div role="tablist" aria-label="Xidmət" className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map(([value, label]) => {
          const selected = value === tab
          return (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setFilters({ service: value || undefined })}
              className={`-mb-px border-b-2 px-4 py-2 text-body ${selected ? 'border-primary font-semibold text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'}`}
            >
              {label}
            </button>
          )
        })}
      </div>
      {body}
      <MethodsByMonth query={monthly} to={range.to} />
      {drill && <PayersDrawer drill={drill} onClose={() => setDrill(null)} />}
    </>
  )
}

function Summary({ data, tab, range, paymentsLink, onDrill }) {
  const { methods, users } = data
  const scope = tab ? PAID_SERVICE_LABELS[tab] : ALL_PAID_SERVICES_LABEL
  return (
    <>
      <p className="-mt-2 text-caption text-text-secondary">
        {formatDisplayRange(range.from, range.to)} · {scope}: hər metodla ən azı bir uğurlu ödəniş etmiş istifadəçilərin sayı. Bir neçə metodla
        ödəyən istifadəçi hər birində sayılır, ona görə üç rəqəmin cəmi ödəniş edənlərin sayından çox ola bilər.
        {paymentsLink && (
          <>
            {' '}
            <Link to={paymentsLink} className="font-semibold text-primary hover:underline">
              Ödənişlərin siyahısı
            </Link>
          </>
        )}
      </p>
      <section aria-label="Ödəyən istifadəçilər — metoda görə" className="grid grid-cols-1 gap-[var(--layout-gap)] lg:grid-cols-3">
        {CHARGE_METHODS.map((m) => (
          <MethodCard key={m} method={m} count={methods[m].users} total={users.total} onDrill={onDrill} />
        ))}
      </section>
      <TreeCard
        dataCard="users"
        heading="Hansı metodla ödəyirlər"
        head={{
          icon: Users,
          tone: 'violet',
          label: 'Ödəniş edən istifadəçilər',
          caption: 'Seçilmiş günlərdə ən azı bir uğurlu ödənişi olanlar',
          count: users.total,
          drill: { part: 'all', title: 'Ödəniş edən istifadəçilər' },
        }}
        leaves={[
          ...CHARGE_METHODS.map((m) => ({
            id: m,
            label: CHARGE_METHOD_ONLY_LABELS[m],
            note: 'bütün ödənişləri bu metodla',
            count: users.onlyOne[m],
            dot: CHARGE_METHOD_COLORS[m],
            drill: { part: m, title: `Ödəniş edən istifadəçilər — ${CHARGE_METHOD_ONLY_LABELS[m]}` },
          })),
          {
            id: 'several',
            label: 'Bir neçə metodla',
            note: 'ən azı iki fərqli metodla ödəyib',
            count: users.several,
            dot: '#94A3B8',
            drill: { part: 'several', title: 'Ödəniş edən istifadəçilər — Bir neçə metodla' },
          },
        ]}
        footer={`Faiz — ödəniş edənlərə görə. Dörd hissənin cəmi = ${formatNumber(users.total)}; hər istifadəçi yalnız birində sayılır.`}
        canDrill={Boolean(onDrill)}
        onDrill={onDrill}
      />
    </>
  )
}

/** Users who paid with the method at least once; opens their list when the user may open lists. */
function MethodCard({ method, count, total, onDrill }) {
  const label = CHARGE_METHOD_PAYER_LABELS[method]
  const canOpen = Boolean(onDrill) && count > 0
  const body = (
    <>
      <KpiWatermark />
      <div className="flex w-full items-start justify-between gap-2">
        <KpiHead
          icon={METHOD_ICONS[method]}
          tone={METHOD_TONES[method]}
          value={formatNumber(count)}
          valueAttr={String(count)}
          label={label}
          caption={`Ödəniş edən istifadəçilərin payı: ${formatShare(count, total)}`}
        />
        {canOpen && <ChevronRight size={18} className="mt-1 shrink-0 text-text-secondary" aria-hidden="true" />}
      </div>
    </>
  )
  return canOpen ? (
    <button
      type="button"
      data-card={method}
      aria-label={`${label}: ${formatNumber(count)} — siyahını aç`}
      onClick={() => onDrill({ part: `WITH_${method}`, title: label })}
      className={`${KPI_CARD_CLASS} w-full text-left outline-offset-2 hover:shadow-[0_4px_16px_rgba(16,24,40,0.10)]`}
    >
      {body}
    </button>
  ) : (
    <article data-card={method} aria-label={label} className={KPI_CARD_CLASS}>
      {body}
    </article>
  )
}

/**
 * Month-by-month chart model (pure → unit-tested): three columns side by side per month, one per
 * method. Never stacked: a user of several methods is in each of them.
 */
export function methodsChartData(months) {
  return monthlyChart({
    months: months.map((m) => m.month),
    notes: months.map((m) => (m.partial ? 'Ay hələ bitməyib' : null)),
    groups: CHARGE_METHODS.map((method) => {
      const name = CHARGE_METHOD_LABELS[method]
      return { id: method, label: name, series: [{ id: method, name, color: CHARGE_METHOD_COLORS[method], data: months.map((m) => m[method]) }] }
    }),
    footer: (i) => [{ name: 'Ödəniş edən istifadəçilər', value: formatNumber(months[i].total) }],
  })
}

function MethodsByMonth({ query, to }) {
  const s = query.state
  const result = s.status === 'success' ? s.data : s.status === 'loading' ? s.previous : undefined
  const months = result?.data?.months ?? null
  const data = useMemo(() => (months && months.length ? methodsChartData(months) : null), [months])
  const partialNote = partialMonthNote(to, DEMO_REFERENCE_DATE)
  const state = s.status === 'error' ? 'ERROR' : !result ? 'LOADING' : !data ? 'UNAVAILABLE' : data.series.every((x) => x.data.every((v) => v === 0)) ? 'EMPTY' : 'SUCCESS'
  return (
    <ChartCard
      id="charge-methods-monthly"
      title="Ödəyən istifadəçilər — metoda görə, aylar üzrə"
      period={months?.length ? `Hər ay: həmin metodla ən azı bir dəfə ödəyən istifadəçilər · son ${months.length} ay` : 'Hər ay: həmin metodla ən azı bir dəfə ödəyən istifadəçilər'}
      state={state}
      table={data?.table}
      note={partialNote}
      onRetry={query.refresh}
    >
      {data && <MonthlyChart data={data} />}
    </ChartCard>
  )
}
