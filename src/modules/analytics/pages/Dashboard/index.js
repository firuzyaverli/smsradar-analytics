import { useMemo } from 'react'
import { buildAccidentHistoryLines, buildSingleMetric, buildSubscriptionLines, unavailableMessage } from '../../charts/series'
import { SERIES_COLORS } from '../../charts/palette'
import { TimeChart } from '../../charts'
import { timeTable } from '../../charts/tables'
import { ChartCard, StatCard } from '../../components'
import { usePermission } from '../../permissions'
import { formatDisplayRange } from '../../utils/dates'
import { PageScaffold } from '../PageScaffold'
import { buildStatCards } from './cards'
import { ChargeStatusChart, SubscriptionStatusChart } from './QueryCharts'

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

function MetricChart({ id, title, period, data, type }) {
  return (
    <ChartCard
      id={id}
      title={title}
      period={period}
      state={data.availability}
      unavailableMessage={unavailableMessage(data)}
      {...(data.unavailableSeries.length > 0 && data.series.length > 0
        ? { note: `${data.unavailableSeries.join(', ')}: bu dataset üzrə mövcud deyil` }
        : {})}
      table={timeTable(data)}
    >
      <TimeChart data={data} type={type} />
    </ChartCard>
  )
}

function DashboardContent({ range, dataset, metrics, refreshToken }) {
  const detailsAllowed = usePermission('analytics.view_details')
  const rows = metrics.data
  const cards = useMemo(() => buildStatCards(rows, dataset, range), [rows, dataset, range])
  const period = formatDisplayRange(range.from, range.to)

  const charts = useMemo(
    () => [
      { id: 'vehicles', title: 'Avtomobillər', type: 'line', data: buildSubscriptionLines(rows, 'vehicles', dataset, range) },
      { id: 'premium', title: 'Premium', type: 'line', data: buildSubscriptionLines(rows, 'premium', dataset, range) },
      { id: 'exam', title: 'İmtahan', type: 'line', data: buildSubscriptionLines(rows, 'exam', dataset, range) },
      { id: 'licenses', title: 'Vəsiqələr', type: 'line', data: buildSubscriptionLines(rows, 'licenses', dataset, range) },
      { id: 'card_customers', title: 'Kart müştəriləri', type: 'area', data: buildSingleMetric(rows, 'card_customers_total', dataset, range, SERIES_COLORS.total) },
      { id: 'lottery', title: 'Loto şansları', type: 'area', data: buildSingleMetric(rows, 'lottery_chances_total', dataset, range, SERIES_COLORS.total) },
      { id: 'premium_exam', title: 'Premium + İmtahan', type: 'area', data: buildSingleMetric(rows, 'premium_exam_active_users', dataset, range, SERIES_COLORS.total) },
      { id: 'accidents', title: 'Qəza tarixçəsi (3 AZN + 6 AZN)', type: 'line', data: buildAccidentHistoryLines(rows, dataset, range) },
      { id: 'new_users', title: 'Yeni istifadəçilər', type: 'bar', data: buildSingleMetric(rows, 'new_users', dataset, range, SERIES_COLORS.total) },
      { id: 'vehicle_additions', title: 'Yeni avtomobil əlavələri', type: 'bar', data: buildSingleMetric(rows, 'vehicle_additions', dataset, range, SERIES_COLORS.total) },
    ],
    [rows, dataset, range],
  )

  return (
    <>
      <section aria-label="Statistik kartlar" className="grid grid-cols-1 gap-[var(--layout-gap)] sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => (
          <StatCard key={c.id} card={c} detailsAllowed={detailsAllowed} />
        ))}
      </section>
      <section aria-label="Qrafiklər" className="grid grid-cols-1 gap-[var(--layout-gap)] xl:grid-cols-2">
        {charts.map((c) => (
          <MetricChart key={c.id} id={c.id} title={c.title} period={period} data={c.data} type={c.type} />
        ))}
        <SubscriptionStatusChart dataset={dataset} range={range} refreshToken={refreshToken} />
        <ChargeStatusChart dataset={dataset} range={range} refreshToken={refreshToken} />
      </section>
    </>
  )
}
