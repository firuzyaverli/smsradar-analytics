import { useId, useMemo, useState } from 'react'
import { DonutChart, MonthlyChart } from '../../../charts'
import { buildStatusDonut } from '../../../charts/series'
import { donutTable } from '../../../charts/tables'
import { ChartCard } from '../../../components'
import { useServiceQuery } from '../../../hooks/useServiceQuery'
import { SERVICES } from '../../../registry/enums'
import { MESSAGES, SERVICE_LABELS } from '../../../registry/labels'
import { useAnalyticsService } from '../../../services/ServiceContext'
import { formatDisplayDate } from '../../../utils/dates'
import { chargesMonthly, monthlyPeriod, subscriptionMonthly } from '../monthlyCharts'

/** Card state of a monthly query: loading / error first, then the result's availability. */
export const monthlyState = (query) => query.status ?? query.result?.availability ?? 'LOADING'

/** Months and their last day of a getDashboardMonthly query (nulls while loading / without data). */
export function monthlyOf(query) {
  const data = query.result?.availability === 'UNAVAILABLE' ? null : (query.result?.data ?? null)
  return { months: data?.months ?? null, to: data?.to ?? null }
}

/** Chart state from a query: keeps the previous data while reloading (stable layout). */
export function useChartQuery(load, refreshToken) {
  const { state, refresh } = useServiceQuery(load, refreshToken)
  const result = state.status === 'success' ? state.data : state.status === 'loading' ? state.previous : undefined
  const status = state.status === 'error' ? 'ERROR' : !result ? 'LOADING' : null
  return { result, status, refresh }
}

/**
 * Chart 11 (spec §10): service selector (default Premium) +
 * Donut = last-day status snapshot / Əməliyyatlar = the last 12 months, per month that month's
 * activations and deactivations of the service (`monthly` = the page's getDashboardMonthly query).
 */
export function SubscriptionStatusChart({ dataset, range, monthly, refreshToken }) {
  const service = useAnalyticsService()
  const selectId = useId()
  const [svc, setSvc] = useState('PREMIUM')
  const [view, setView] = useState('status')

  const loadDonut = useMemo(
    () => () => service.getSubscriptionStatusDistribution({ dataset, date: range.to, service: svc }),
    [service, dataset, range.to, svc],
  )
  const donutQuery = useChartQuery(loadDonut, refreshToken)

  const donut = buildStatusDonut(donutQuery.result?.data ?? null, donutQuery.result?.availability ?? 'UNAVAILABLE')
  const { months, to } = monthlyOf(monthly)
  const bars = useMemo(() => (months ? subscriptionMonthly(months, to, svc) : null), [months, to, svc])
  const isDonut = view === 'status'
  const query = isDonut ? donutQuery : monthly
  const state = isDonut ? (query.status ?? donut.availability) : monthlyState(monthly)

  const actions = (
    <>
      <label htmlFor={selectId} className="sr-only">
        Xidmət
      </label>
      <select
        id={selectId}
        value={svc}
        onChange={(e) => setSvc(e.target.value)}
        className="h-8 rounded-[var(--radius-control)] border border-border bg-card px-2 text-body"
      >
        {SERVICES.map((s) => (
          <option key={s} value={s}>
            {SERVICE_LABELS[s]}
          </option>
        ))}
      </select>
      <div role="group" aria-label="Görünüş" className="inline-flex rounded-[var(--radius-control)] border border-border p-0.5">
        {(
          [
            ['status', 'Statuslar'],
            ['events', 'Əməliyyatlar'],
          ]
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => setView(v)}
            className={`h-7 rounded-[4px] px-2 text-caption ${view === v ? 'bg-primary text-white' : 'text-text-secondary hover:bg-neutral-bg'}`}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  )

  return (
    <ChartCard
      id="subscription_status"
      title="Abunəlik statusları və əməliyyatları"
      period={
        isDonut
          ? `${SERVICE_LABELS[svc]} · ${formatDisplayDate(range.to)} vəziyyəti`
          : `${SERVICE_LABELS[svc]} · ${monthlyPeriod('aktiv olan və deaktiv olan abunəliklər', months ?? [])}`
      }
      state={state}
      unavailableMessage={dataset === 'imported' ? MESSAGES.metricUnavailableForDataset : MESSAGES.noDataInRange}
      actions={actions}
      table={isDonut ? donutTable(donut) : bars?.table}
      onRetry={query.refresh}
    >
      {isDonut ? <DonutChart data={donut} /> : bars && <MonthlyChart data={bars} />}
    </ChartCard>
  )
}

/** Chart 12: the last 12 months, per month that month's charge attempts (Uğurlu / Uğursuz stacked). */
export function ChargeStatusChart({ dataset, monthly }) {
  const { months, to } = monthlyOf(monthly)
  const data = useMemo(() => (months ? chargesMonthly(months, to) : null), [months, to])
  return (
    <ChartCard
      id="charges"
      title="Charge əməliyyatları"
      period={monthlyPeriod('uğurlu və uğursuz charge cəhdləri', months ?? [])}
      state={monthlyState(monthly)}
      unavailableMessage={dataset === 'imported' ? MESSAGES.metricUnavailableForDataset : MESSAGES.noDataInRange}
      table={data?.table}
      onRetry={monthly.refresh}
    >
      {data && <MonthlyChart data={data} />}
    </ChartCard>
  )
}
