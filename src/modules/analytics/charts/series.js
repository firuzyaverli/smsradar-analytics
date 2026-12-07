import { CHARGE_STATUS_LABELS, MESSAGES, SUBSCRIPTION_STATUS_LABELS } from '../registry/labels'
import { getMetric, isMetricAvailable } from '../registry/metrics'
import { eachDay } from '../utils/dates'
import { CHARGE_STACK_ORDER, CHARGE_STATUS_COLORS, DONUT_STATUS_GROUPS, SERIES_COLORS, SUBSCRIPTION_STATUS_COLORS } from './palette'

/**
 * Pure chart-data builders (no ApexCharts dependency → unit-testable).
 * Days without data are `null` → gaps in the chart, never a fake 0 / flat line.
 */

/** Availability over all series values: no number → UNAVAILABLE; any null day → PARTIAL. */
export function chartAvailability(series, days) {
  if (series.length === 0 || days === 0) return 'UNAVAILABLE'
  const values = series.flatMap((s) => s.data)
  const known = values.filter((v) => v !== null)
  if (known.length === 0) return 'UNAVAILABLE'
  const dayHasData = Array.from({ length: days }, (_, i) => series.some((s) => s.data[i] !== null))
  if (dayHasData.some((d) => !d)) return 'PARTIAL'
  return known.every((v) => v === 0) ? 'EMPTY' : 'SUCCESS'
}

export function metricSeries(rows, metricKey, range) {
  const byDate = new Map()
  for (const r of rows) if (r.metricKey === metricKey) byDate.set(r.date, r.value)
  return eachDay(range.from, range.to).map((d) => byDate.get(d) ?? null)
}

/** Time series for registry metrics; metrics unavailable in the dataset are listed, not drawn. */
export function buildMetricChart(
  rows,
  specs,
  dataset,
  range,
) {
  const categories = eachDay(range.from, range.to)
  const series = []
  const unavailableSeries = []
  for (const s of specs) {
    if (!isMetricAvailable(s.key, dataset)) {
      unavailableSeries.push(s.name)
      continue
    }
    series.push({ name: s.name, data: metricSeries(rows, s.key, range), color: s.color, ...(s.dash ? { dash: s.dash } : {}) })
  }
  return { categories, series, unavailableSeries, availability: chartAvailability(series, categories.length) }
}

/** Charts 1–4: active / inactive / total subscriptions of a service. Inactive is dashed. */
export function buildSubscriptionLines(
  rows,
  prefix,
  dataset,
  range,
) {
  return buildMetricChart(
    rows,
    [
      { key: `${prefix}_active`, name: 'Aktiv', color: SERIES_COLORS.active },
      { key: `${prefix}_inactive`, name: 'Deaktiv', color: SERIES_COLORS.inactive, dash: 6 },
      { key: `${prefix}_total`, name: 'Hamısı', color: SERIES_COLORS.total },
    ],
    dataset,
    range,
  )
}

/** Charts 5–10: one metric. */
export function buildSingleMetric(rows, key, dataset, range, color) {
  return buildMetricChart(rows, [{ key, name: getMetric(key)?.label ?? key, color }], dataset, range)
}

function countsChart(
  data,
  keys,
  name,
  color,
  options,
) {
  const categories = data.map((d) => d.date)
  const present = options.onlyPresent ? keys.filter((k) => data.some((d) => (d.counts?.[k] ?? 0) > 0)) : keys
  const series = present.map((k) => ({ name: name(k), color: color(k), data: data.map((d) => (d.counts ? d.counts[k] : null)) }))
  // With no present status at all, keep the zero series so "0" stays visible as data.
  const shown = series.length > 0 ? series : keys.slice(0, 1).map((k) => ({ name: name(k), color: color(k), data: data.map((d) => (d.counts ? d.counts[k] : null)) }))
  return { categories, series: shown, unavailableSeries: [], availability: chartAvailability(shown, categories.length) }
}

/** Chart 11 (bar view): activation vs deactivation events per day. */
export function buildEventBars(data) {
  return countsChart(
    data,
    ['activation', 'deactivation'],
    (k) => (k === 'activation' ? 'Aktivləşmə' : 'Deaktivləşmə'),
    (k) => (k === 'activation' ? SERIES_COLORS.active : SERIES_COLORS.inactive),
    { onlyPresent: false },
  )
}

/** Chart 12: stacked charge attempts — only statuses that occur, in validated order. */
export function buildChargeStack(data) {
  return countsChart(data, CHARGE_STACK_ORDER, (k) => CHARGE_STATUS_LABELS[k], (k) => CHARGE_STATUS_COLORS[k], {
    onlyPresent: true,
  })
}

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

/** Unavailable text: the metric does not exist in this dataset vs. no data in the range. */
export function unavailableMessage(data) {
  return data.series.length === 0 && data.unavailableSeries.length > 0 ? MESSAGES.metricUnavailableForDataset : MESSAGES.noDataInRange
}

/** Qəza tarixçəsi chart: 3 AZN and 6 AZN packages and their total (3 + 6). */
export function buildAccidentHistoryLines(rows, dataset, range) {
  return buildMetricChart(
    rows,
    [
      { key: 'accident_history_azn3', name: '3 AZN', color: SERIES_COLORS.active },
      { key: 'accident_history_azn6', name: '6 AZN', color: SERIES_COLORS.pending },
      { key: 'accident_history_total', name: 'Cəmi', color: SERIES_COLORS.total },
    ],
    dataset,
    range,
  )
}
