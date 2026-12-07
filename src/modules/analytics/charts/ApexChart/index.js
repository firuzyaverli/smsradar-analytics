import { lazy, Suspense } from 'react'
import { CHART_HEIGHT, donutOptions, monthlyChartOptions, timeChartOptions } from '../options'
import { usePendingLoad } from '../../hooks/pendingQueries'

/** ApexCharts is loaded lazily: it never enters the main bundle. */
const ReactApexChart = lazy(() => import('../apexCore'))

function Fallback() {
  usePendingLoad(true)
  return <div className="animate-pulse rounded-[var(--radius-card)] bg-neutral-bg" style={{ height: CHART_HEIGHT }} />
}

export function TimeChart({ data, type, stacked }) {
  return (
    <Suspense fallback={<Fallback />}>
      <ReactApexChart
        type={type}
        height={CHART_HEIGHT}
        options={timeChartOptions(data, type, stacked)}
        series={data.series.map((s) => ({ name: s.name, data: s.data }))}
      />
    </Suspense>
  )
}

export function DonutChart({ data }) {
  return (
    <Suspense fallback={<Fallback />}>
      <ReactApexChart type="donut" height={CHART_HEIGHT} options={donutOptions(data)} series={data.values} />
    </Suspense>
  )
}

/**
 * Month-by-month columns (grouped or stacked) with an HTML legend on top;
 * `onSelect(seriesIndex, monthIndex)` opens the drill-down.
 */
export function MonthlyChart({ data, onSelect }) {
  return (
    <div className="flex flex-col gap-2">
      <ul aria-label="Legend" className="flex flex-wrap gap-x-5 gap-y-1">
        {data.groups.map((g) => (
          <li key={g.id} className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-text-secondary">
            {g.label && g.series.length > 1 && <span className="font-semibold text-text-primary">{g.label}:</span>}
            {g.series.map((s) => (
              <span key={s.id} className="inline-flex items-center gap-1.5">
                <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden="true" />
                {s.name}
              </span>
            ))}
          </li>
        ))}
      </ul>
      <Suspense fallback={<Fallback />}>
        <ReactApexChart
          type="bar"
          height={CHART_HEIGHT}
          options={monthlyChartOptions(data, onSelect)}
          series={data.series.map((s) => ({ name: s.name, data: s.data, ...(data.stacked ? { group: s.group } : {}) }))}
        />
      </Suspense>
    </div>
  )
}
