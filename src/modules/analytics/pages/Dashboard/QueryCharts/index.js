import { useId, useMemo, useState } from 'react'
import { DonutChart, TimeChart } from '../../../charts'
import { buildChargeStack, buildEventBars, buildStatusDonut } from '../../../charts/series'
import { donutTable, timeTable } from '../../../charts/tables'
import { ChartCard } from '../../../components'
import { useServiceQuery } from '../../../hooks/useServiceQuery'
import { SERVICES } from '../../../registry/enums'
import { MESSAGES, SERVICE_LABELS } from '../../../registry/labels'
import { useAnalyticsService } from '../../../services/ServiceContext'
import { formatDisplayDate, formatDisplayRange } from '../../../utils/dates'

/** Chart state from a query: keeps the previous data while reloading (stable layout). */
function useChartQuery(load, refreshToken) {
  const { state, refresh } = useServiceQuery(load, refreshToken)
  const result = state.status === 'success' ? state.data : state.status === 'loading' ? state.previous : undefined
  const status = state.status === 'error' ? 'ERROR' : !result ? 'LOADING' : null
  return { result, status, refresh }
}

/**
 * Chart 11 (spec §10): service selector (default Premium) +
 * Donut = last-day status snapshot / Bar = activation & deactivation events in the interval.
 */
export function SubscriptionStatusChart({ dataset, range, refreshToken }) {
  const service = useAnalyticsService()
  const selectId = useId()
  const [svc, setSvc] = useState('PREMIUM')
  const [view, setView] = useState('status')

  const loadDonut = useMemo(
    () => () => service.getSubscriptionStatusDistribution({ dataset, date: range.to, service: svc }),
    [service, dataset, range.to, svc],
  )
  const loadEvents = useMemo(
    () => () => service.getSubscriptionEventSeries({ dataset, from: range.from, to: range.to, service: svc }),
    [service, dataset, range.from, range.to, svc],
  )
  const donutQuery = useChartQuery(loadDonut, refreshToken)
  const eventsQuery = useChartQuery(loadEvents, refreshToken)

  const donut = buildStatusDonut(donutQuery.result?.data ?? null, donutQuery.result?.availability ?? 'UNAVAILABLE')
  const bars = buildEventBars(eventsQuery.result?.data ?? [])
  const isDonut = view === 'status'
  const query = isDonut ? donutQuery : eventsQuery
  const state = query.status ?? (isDonut ? donut.availability : bars.availability)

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
          : `${SERVICE_LABELS[svc]} · ${formatDisplayRange(range.from, range.to)}`
      }
      state={state}
      unavailableMessage={dataset === 'imported' ? MESSAGES.metricUnavailableForDataset : MESSAGES.noDataInRange}
      actions={actions}
      table={isDonut ? donutTable(donut) : timeTable(bars)}
      onRetry={query.refresh}
    >
      {isDonut ? <DonutChart data={donut} /> : <TimeChart data={bars} type="bar" />}
    </ChartCard>
  )
}

/** Chart 12: stacked charge attempts by status (only statuses that occur). */
export function ChargeStatusChart({ dataset, range, refreshToken }) {
  const service = useAnalyticsService()
  const load = useMemo(
    () => () => service.getChargeStatusSeries({ dataset, from: range.from, to: range.to }),
    [service, dataset, range.from, range.to],
  )
  const query = useChartQuery(load, refreshToken)
  const data = buildChargeStack(query.result?.data ?? [])
  return (
    <ChartCard
      id="charges"
      title="Charge əməliyyatları"
      period={formatDisplayRange(range.from, range.to)}
      state={query.status ?? data.availability}
      unavailableMessage={dataset === 'imported' ? MESSAGES.metricUnavailableForDataset : MESSAGES.noDataInRange}
      table={timeTable(data)}
      onRetry={query.refresh}
    >
      <TimeChart data={data} type="bar" stacked />
    </ChartCard>
  )
}
