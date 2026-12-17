import { useMemo } from 'react'
import { MonthlyChart } from '../../charts'
import { ChartCard, StatCard } from '../../components'
import { PendingQueriesProvider } from '../../hooks/pendingQueries'
import { usePermission } from '../../permissions'
import { MESSAGES } from '../../registry/labels'
import { useAnalyticsService } from '../../services/ServiceContext'
import { DEMO_REFERENCE_DATE } from '../../utils/datePresets'
import { liveMomentLabel } from '../../utils/dates'
import { PageScaffold } from '../PageScaffold'
import { buildCardCharts, cardChartsNote, CARD_CHART_KEYS, CARD_CHARTS, windowStart } from './cardCharts'
import { buildStatCards } from './cards'
// Charge əməliyyatları is hidden for now (user request 08.12.2026); ChargeStatusChart stays in QueryCharts.
import { SubscriptionStatusChart, useChartQuery } from './QueryCharts'

export function DashboardPage() {
  return (
    <PageScaffold
      page="dashboard"
      title="Ümumi panel"
      keepLayoutWhenUnavailable
    >
      {(ctx) => <DashboardContent {...ctx} />}
    </PageScaffold>
  )
}

function DashboardContent({ range, dataset, metrics, refreshToken }) {
  const detailsAllowed = usePermission('analytics.view_details')
  const service = useAnalyticsService()
  const rows = metrics.data
  const moment = liveMomentLabel(range.to, metrics.generatedAt, service.isLive)
  const cards = useMemo(() => buildStatCards(rows, dataset, range, moment), [rows, dataset, range, moment])

  // The cards month by month: the same daily metrics over the last 12 months up to the range's last day.
  const loadYear = useMemo(
    () => () => service.getDailyMetrics({ dataset, from: windowStart(range.to), to: range.to, metricKeys: CARD_CHART_KEYS }),
    [service, dataset, range.to],
  )
  const year = useChartQuery(loadYear, refreshToken)
  const yearRows = year.result?.data ?? null
  const charts = useMemo(() => (yearRows ? buildCardCharts(yearRows, dataset, range.to).charts : null), [yearRows, dataset, range.to])

  // Each month's events (getDashboardMonthly) fed only the removed "Əməliyyatlar" view and the hidden
  // Charge əməliyyatları chart, so it is not loaded. To bring the Charge chart back:
  //   const monthly = useChartQuery(useMemo(() => () => service.getDashboardMonthly({ dataset, to: range.to }), [service, dataset, range.to]), refreshToken)

  const unavailableMessage = dataset === 'imported' ? MESSAGES.metricUnavailableForDataset : MESSAGES.noDataInRange
  const cardChartState = (c) => (year.status ? year.status : c ? c.availability : 'LOADING')

  return (
    <>
      <section aria-label="Statistik kartlar" className="grid grid-cols-1 gap-[var(--layout-gap)] sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <StatCard key={c.id} card={c} detailsAllowed={detailsAllowed} />
        ))}
      </section>
      {/* The charts load on their own (each shows its own loader): the page loader waits only for the
          cards, not for the 12-month charts and the chart library (user, 13.12.2026). */}
      <PendingQueriesProvider value={null}>
        <p className="text-caption text-text-secondary" data-charts-note>
          {cardChartsNote(range.to, DEMO_REFERENCE_DATE)}
        </p>
        <section aria-label="Qrafiklər" className="grid grid-cols-1 gap-[var(--layout-gap)] xl:grid-cols-2">
          {(charts ?? CARD_CHARTS.map((c) => ({ id: c.id, title: c.title }))).map((c) => (
            <ChartCard
              key={c.id}
              id={c.id}
              title={c.title}
              period={c.period}
              state={cardChartState(charts ? c : null)}
              unavailableMessage={unavailableMessage}
              table={c.data?.table}
              onRetry={year.refresh}
            >
              {c.data && <MonthlyChart data={c.data} />}
            </ChartCard>
          ))}
          <SubscriptionStatusChart dataset={dataset} range={range} refreshToken={refreshToken} />
          {/* <ChargeStatusChart dataset={dataset} monthly={monthly} /> */}
        </section>
      </PendingQueriesProvider>
    </>
  )
}
