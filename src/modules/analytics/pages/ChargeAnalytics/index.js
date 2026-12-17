import { ChevronRight, CreditCard, Smartphone, Users, Wallet } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router'
import { MonthlyChart } from '../../charts'
import { monthlyChart } from '../../charts/monthly'
import { CHARGE_METHOD_COLORS } from '../../charts/palette'
import { ChartCard, ErrorState, KPI_CARD_CLASS, KpiHead, KpiWatermark, LoadingSkeleton, UnavailableState } from '../../components'
import { useServiceQuery } from '../../hooks/useServiceQuery'
import { useUrlFilters } from '../../hooks/useUrlFilters'
import { usePermission } from '../../permissions'
import { CHARGE_METHODS, isOneOf, SERVICES } from '../../registry/enums'
import { CHARGE_METHOD_LABELS, CHARGE_METHOD_ONLY_LABELS, MESSAGES, SERVICE_LABELS } from '../../registry/labels'
import { useAnalyticsService } from '../../services/ServiceContext'
import { formatDisplayRange } from '../../utils/dates'
import { formatNumber, formatSharesOfWhole } from '../../utils/format'
import { serializeFilters } from '../../utils/urlFilters'
import { PageScaffold } from '../PageScaffold'
import { TreeCard } from '../SubscriptionAnalytics/TreeCard'

/**
 * Charge analitikası (user, 13.12.2026): how subscriptions are paid — SMSRadar virtual balance,
 * operator balance or the card account. Only successful payments (the money was taken). Tabs:
 * Hamısı + each service. A method card opens the Ödəniş cəhdləri list with that method + Uğurlu
 * over the same days (the list count = the card).
 */
const TABS = [['', 'Hamısı'], ...SERVICES.map((s) => [s, SERVICE_LABELS[s]])]
const METHOD_ICONS = { VIRTUAL_BALANCE: Wallet, MOBILE_BALANCE: Smartphone, BANK_CARD: CreditCard }
const METHOD_TONES = { VIRTUAL_BALANCE: 'violet', MOBILE_BALANCE: 'teal', BANK_CARD: 'blue' }

/** Shares of the three methods ("45,3%", az-AZ comma), summing to exactly 100,0%. */
const methodShares = (byMethod) => Object.fromEntries(formatSharesOfWhole(CHARGE_METHODS.map((m) => byMethod(m))).map((v, i) => [CHARGE_METHODS[i], v]))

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
  const tab = isOneOf(SERVICES, filters.service) ? filters.service : ''
  const svc = tab || undefined

  const loadSummary = useMemo(
    () => () => service.getChargeMethodSummary({ dataset, from: range.from, to: range.to, service: svc }),
    [service, dataset, range.from, range.to, svc],
  )
  const loadMonthly = useMemo(() => () => service.getChargeMethodMonthly({ dataset, to: range.to, service: svc }), [service, dataset, range.to, svc])
  const summary = useServiceQuery(loadSummary, refreshToken)
  const monthly = useServiceQuery(loadMonthly, refreshToken)

  /** The Ödəniş cəhdləri list behind a card: same days, Uğurlu, that method (none = the total card). */
  const listLink = (method) => ({
    pathname: '/analytics/charges',
    search: `?${serializeFilters({ dataset, from: range.from, to: range.to, service: svc, status: 'SUCCESS', method }).toString()}`,
  })

  const s = summary.state
  const result = s.status === 'success' ? s.data : s.status === 'loading' ? s.previous : undefined
  let body
  if (s.status === 'error') body = <ErrorState onRetry={summary.refresh} />
  else if (!result) body = <LoadingSkeleton rows={3} />
  else if (result.availability === 'UNAVAILABLE' || !result.data) body = <UnavailableState title={dataset === 'imported' ? MESSAGES.metricUnavailableForDataset : MESSAGES.noDataInRange} />
  else body = <Summary data={result.data} tab={tab} range={range} listLink={detailsAllowed ? listLink : null} />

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
      <MethodsByMonth query={monthly} />
    </>
  )
}

function Summary({ data, tab, range, listLink }) {
  const { total, methods, users } = data
  const shares = methodShares((m) => methods[m].payments)
  const userShares = formatSharesOfWhole([...CHARGE_METHODS.map((m) => users.onlyOne[m]), users.several])
  const totalLink = listLink?.()
  const totalLabel = `Uğurlu ödənişlər: ${formatNumber(total.payments)}`
  const scope = tab ? SERVICE_LABELS[tab] : 'bütün abunəliklər'
  return (
    <>
      <p className="-mt-2 text-caption text-text-secondary">
        {formatDisplayRange(range.from, range.to)} · {scope}: yalnız uğurlu ödənişlər (pul çıxıb). Hər ödəniş bir abunəlik dövrüdür (1 AZN).
        Uğursuz cəhdlər sayılmır.
      </p>
      <section aria-label="Ödənişlər — metoda görə" className="grid grid-cols-1 gap-[var(--layout-gap)] sm:grid-cols-2 xl:grid-cols-4">
        <CardShell dataCard="total" link={totalLink} label={totalLink ? `${totalLabel} — siyahını aç` : 'Uğurlu ödənişlər'}>
          <div className="flex items-start justify-between gap-2">
            <KpiHead icon={Wallet} tone="amber" value={formatNumber(total.payments)} valueAttr={String(total.payments)} label="Uğurlu ödənişlər" caption={`${formatNumber(total.amount)} AZN · ${formatNumber(total.users)} istifadəçi`} />
            {totalLink && <ChevronRight size={18} className="mt-1 shrink-0 text-text-secondary" aria-hidden="true" />}
          </div>
          <p className="mt-auto pt-3 text-caption text-text-secondary">Üç metodun cəmi</p>
        </CardShell>
        {CHARGE_METHODS.map((m) => (
          <MethodCard key={m} method={m} value={methods[m]} share={shares[m]} link={listLink?.(m)} />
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
        }}
        leaves={[
          ...CHARGE_METHODS.map((m, i) => ({
            id: m,
            label: CHARGE_METHOD_ONLY_LABELS[m],
            note: 'bütün ödənişləri bu metodla',
            count: users.onlyOne[m],
            shareText: userShares[i],
            dot: CHARGE_METHOD_COLORS[m],
          })),
          { id: 'several', label: 'Bir neçə metodla', note: 'ən azı iki fərqli metodla ödəyib', count: users.several, shareText: userShares[CHARGE_METHODS.length], dot: '#94A3B8' },
        ]}
        footer={`Faiz — ödəniş edənlərə görə. Dörd hissənin cəmi = ${formatNumber(users.total)}; hər istifadəçi yalnız birində sayılır.`}
        canDrill={false}
        onDrill={() => {}}
      />
    </>
  )
}

/** A KPI card: a link to its list when the user may open lists, otherwise a plain card. */
function CardShell({ dataCard, link, label, children }) {
  return link ? (
    <Link to={link} data-card={dataCard} aria-label={label} className={`${KPI_CARD_CLASS} outline-offset-2 hover:shadow-[0_4px_16px_rgba(16,24,40,0.10)]`}>
      <KpiWatermark />
      {children}
    </Link>
  ) : (
    <article data-card={dataCard} aria-label={label} className={KPI_CARD_CLASS}>
      <KpiWatermark />
      {children}
    </article>
  )
}

function MethodCard({ method, value, share, link }) {
  const Icon = METHOD_ICONS[method]
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <KpiHead icon={Icon} tone={METHOD_TONES[method]} value={formatNumber(value.payments)} valueAttr={String(value.payments)} label={CHARGE_METHOD_LABELS[method]} />
        {link && <ChevronRight size={18} className="mt-1 shrink-0 text-text-secondary" aria-hidden="true" />}
      </div>
      <dl className="mt-4 flex flex-col gap-1.5 border-t border-border pt-3">
        {[
          ['Ödənişlərin payı', share],
          ['Məbləğ', `${formatNumber(value.amount)} AZN`],
          ['Bu metodla ödəyən istifadəçi', formatNumber(value.users)],
        ].map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-3">
            <dt className="text-caption text-text-secondary">{k}</dt>
            <dd className="text-body font-semibold text-text-primary tabular-nums" data-value={k}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
  return (
    <CardShell dataCard={method} link={link} label={link ? `${CHARGE_METHOD_LABELS[method]}: ${formatNumber(value.payments)} ödəniş, ${share} — siyahını aç` : CHARGE_METHOD_LABELS[method]}>
      {body}
    </CardShell>
  )
}

/** Month-by-month chart model (pure → unit-tested): one stacked column per month, a part per method. */
export function methodsChartData(months) {
  return monthlyChart({
    months: months.map((m) => m.month),
    notes: months.map((m) => (m.partial ? 'Ay hələ bitməyib' : null)),
    groups: [
      {
        id: 'payments',
        label: 'Uğurlu ödənişlər',
        series: CHARGE_METHODS.map((method) => ({ id: method, name: CHARGE_METHOD_LABELS[method], color: CHARGE_METHOD_COLORS[method], data: months.map((m) => m[method]) })),
        total: months.map((m) => m.total),
      },
    ],
    footer: (i) => {
      const shares = methodShares((method) => months[i][method])
      return CHARGE_METHODS.map((method) => ({ name: `${CHARGE_METHOD_LABELS[method]} — pay`, value: shares[method] }))
    },
  })
}

function MethodsByMonth({ query }) {
  const s = query.state
  const result = s.status === 'success' ? s.data : s.status === 'loading' ? s.previous : undefined
  const months = result?.data?.months ?? null
  const data = useMemo(() => (months && months.length ? methodsChartData(months) : null), [months])
  const state = s.status === 'error' ? 'ERROR' : !result ? 'LOADING' : !data ? 'UNAVAILABLE' : data.series.every((x) => x.data.every((v) => v === 0)) ? 'EMPTY' : 'SUCCESS'
  return (
    <ChartCard
      id="charge-methods-monthly"
      title="Uğurlu ödənişlər — metoda görə, aylar üzrə"
      period={months?.length ? `Hər ay: uğurlu ödənişlər · son ${months.length} ay` : 'Hər ay: uğurlu ödənişlər'}
      state={state}
      table={data?.table}
      onRetry={query.refresh}
    >
      {data && <MonthlyChart data={data} />}
    </ChartCard>
  )
}
