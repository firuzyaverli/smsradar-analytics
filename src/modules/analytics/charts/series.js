import { SUBSCRIPTION_STATUS_LABELS } from '../registry/labels'
import { DONUT_STATUS_GROUPS, SUBSCRIPTION_STATUS_COLORS } from './palette'

/**
 * Pure chart-data builders (no ApexCharts dependency → unit-testable). The time charts are
 * month-by-month (charts/monthly.js); this is the status donut.
 */

/** Chart 11 (donut view): last-day status distribution; statuses with 0 are omitted. */
export function buildStatusDonut(
  distribution,
  availability,
) {
  if (!distribution || availability === 'UNAVAILABLE') return { labels: [], values: [], colors: [], availability: 'UNAVAILABLE' }
  const slices = DONUT_STATUS_GROUPS.map(([status, members]) => [status, members.reduce((n, m) => n + (distribution[m] ?? 0), 0)]).filter(
    ([, value]) => value > 0,
  )
  return {
    labels: slices.map(([s]) => SUBSCRIPTION_STATUS_LABELS[s]),
    values: slices.map(([, value]) => value),
    colors: slices.map(([s]) => SUBSCRIPTION_STATUS_COLORS[s]),
    availability: slices.length === 0 ? 'EMPTY' : 'SUCCESS',
  }
}
