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
import { chargesMonthly, monthlyPeriod } from '../monthlyCharts'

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
 * Chart 11 (spec §10): service selector (default Premium) + donut = the last day's status snapshot.
 * The Statuslar / Əməliyyatlar switch was removed (user request 09.12.2026): statuses only.
 */
export function SubscriptionStatusChart({ dataset, range, refreshToken }) {
  const service = useAnalyticsService()
  const selectId = useId()
  const [svc, setSvc] = useState('PREMIUM')

  const loadDonut = useMemo(
    () => () => service.getSubscriptionStatusDistribution({ dataset, date: range.to, service: svc }),
    [service, dataset, range.to, svc],
  )
  const query = useChartQuery(loadDonut, refreshToken)

  const donut = buildStatusDonut(query.result?.data ?? null, query.result?.availability ?? 'UNAVAILABLE')
  const state = query.status ?? donut.availability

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
    </>
  )

  return (
    <ChartCard
      id="subscription_status"
      title="Abunəlik statusları"
      period={`${SERVICE_LABELS[svc]} · ${formatDisplayDate(range.to)} vəziyyəti`}
      state={state}
      unavailableMessage={dataset === 'imported' ? MESSAGES.metricUnavailableForDataset : MESSAGES.noDataInRange}
      actions={actions}
      table={donutTable(donut)}
      onRetry={query.refresh}
    >
      <DonutChart data={donut} />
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
