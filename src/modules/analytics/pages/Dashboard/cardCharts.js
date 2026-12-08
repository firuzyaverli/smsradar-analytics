import { monthLabel, monthlyChart } from '../../charts/monthly'
import { CARD_CHART_COLORS } from '../../charts/palette'
import { movementMonthsOf } from '../../registry/lifecycleMetrics'
import { getMetric, isMetricAvailable } from '../../registry/metrics'
import { addDays, formatDisplayDate } from '../../utils/dates'
import { metricValue } from './cards'

/**
 * Ümumi panel charts = the stat cards month by month (user decision 08.12.2026): one chart per
 * card, same metrics, same labels, same rules (`metricValue` of cards.js):
 * - a SNAPSHOT card ("… vəziyyəti") → each column = the value on the month's last day
 *   (the last month: the header range's last day → that column = the card);
 * - a FLOW card ("01.01.2026 – …") → each column = the month's sum (12 months = the card when
 *   the range starts on the first month's first day).
 * The last 12 months up to the range's last day, from the data's first month. Pure → unit-tested.
 */

const serviceChart = (id, prefix, title) => ({
  id,
  title,
  kind: 'SNAPSHOT',
  what: 'aktiv və deaktiv abunəliklər',
  group: { label: 'Ümumi abunəliklər', totalKey: `${prefix}_total` },
  parts: [
    [`${prefix}_active`, 'Aktiv abunəliklər', CARD_CHART_COLORS[id][0]],
    [`${prefix}_inactive`, 'Deaktiv abunəliklər', CARD_CHART_COLORS[id][1]],
  ],
})

const singleChart = (id, key, kind, what) => ({ id, title: getMetric(key).label, kind, what, parts: [[key, getMetric(key).label, CARD_CHART_COLORS[id][0]]] })

/** In the cards' order (cards.js); cards without a chart: HIDDEN_CARD_CHARTS. */
export const HIDDEN_CARD_CHARTS = ['premium_exam']

export const CARD_CHARTS = [
  serviceChart('vehicles', 'vehicles', 'Avtomobillər'),
  serviceChart('premium', 'premium', 'Premium'),
  serviceChart('exam', 'exam', 'İmtahan'),
  serviceChart('licenses', 'licenses', 'Vəsiqələr'),
  singleChart('card_customers', 'card_customers_total', 'SNAPSHOT', 'kart müştəriləri'),
  singleChart('lottery', 'lottery_chances_total', 'SNAPSHOT', 'loto şansları'),
  // Hidden for now (user request 08.12.2026) — the card stays:
  // singleChart('premium_exam', 'premium_exam_active_users', 'SNAPSHOT', 'Premium + İmtahan aktiv istifadəçilər'),
  {
    id: 'auto_report',
    title: 'Avto hesabat',
    kind: 'FLOW',
    what: 'uğurlu və uğursuz ödəniş cəhdləri',
    group: { label: 'Cəmi cəhd', totalKey: 'auto_report_attempts' },
    // Each status split by package in the tooltip / table (3 AZN + 6 AZN = the status).
    parts: ['successful', 'failed'].map((status, n) => [
      `auto_report_${status}`,
      n === 0 ? 'Uğurlu' : 'Uğursuz',
      CARD_CHART_COLORS.auto_report[n],
      [
        [`auto_report_${status}_azn3`, '3 AZN'],
        [`auto_report_${status}_azn6`, '6 AZN'],
      ],
    ]),
  },
  // Total = Aktiv + Deaktiv (Deaktiv = account Silinib by the month's end).
  {
    id: 'users_total',
    title: getMetric('users_total').label,
    kind: 'SNAPSHOT',
    what: 'aktiv və deaktiv istifadəçilər',
    group: { label: 'Ümumi istifadəçilər', totalKey: 'users_total' },
    parts: [
      ['users_active', 'Aktiv istifadəçilər', CARD_CHART_COLORS.users_total[0]],
      ['users_inactive', 'Deaktiv istifadəçilər', CARD_CHART_COLORS.users_total[1]],
    ],
  },
  singleChart('new_users', 'new_users', 'FLOW', 'yeni istifadəçilər'),
  singleChart('vehicle_additions', 'vehicle_additions', 'FLOW', 'yeni avtomobil əlavələri'),
  singleChart('activated', 'activated_subscriptions', 'FLOW', 'aktivləşən abunəliklər'),
  singleChart('deactivated', 'deactivated_subscriptions', 'FLOW', 'deaktiv olan abunəliklər'),
]

/** Every metric the charts read. */
export const CARD_CHART_KEYS = [
  ...new Set(CARD_CHARTS.flatMap((c) => [...c.parts.flatMap((p) => [p[0], ...(p[3] ?? []).map((s) => s[0])]), ...(c.group?.totalKey ? [c.group.totalKey] : [])])),
]

/** First day of the 12-month window that ends with `to`'s month. */
export function windowStart(to) {
  let y = Number(to.slice(0, 4))
  let m = Number(to.slice(5, 7)) - 11
  if (m < 1) {
    m += 12
    y -= 1
  }
  return `${y}-${String(m).padStart(2, '0')}-01`
}

/** The month's last day, cut at `to`. */
function monthEnd(month, to) {
  const [y, m] = month.split('-').map(Number)
  const last = addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1)
  return last > to ? to : last
}

/** Card subtitle: what a column means + the months shown. */
export function cardChartPeriod(chart, months) {
  const what = chart.kind === 'SNAPSHOT' ? `Hər ayın sonuna: ${chart.what}` : `Hər ay: ${chart.what}`
  return months.length === 0 ? what : `${what} · ${monthLabel(months[0])} – ${monthLabel(months.at(-1))}`
}

/**
 * The months of the charts: the last 12 up to `to`, from the first month with any row.
 * `rows` = getDailyMetrics rows of [windowStart(to), to].
 */
export function cardChartMonths(rows, to) {
  const first = rows.reduce((min, r) => (r.date < min ? r.date : min), to)
  return rows.length === 0 ? [] : movementMonthsOf(to, first)
}

/**
 * One chart: { availability, data } — data = the month-by-month chart model (null when nothing
 * to draw). A metric missing from the dataset drops its part (the card says "not in dataset").
 */
export function buildCardChart(chart, rowsByKey, months, dataset, to) {
  const parts = chart.parts.filter(([key]) => isMetricAvailable(key, dataset))
  if (parts.length === 0 || months.length === 0) return { availability: 'UNAVAILABLE', data: null }
  const ranges = months.map((month) => ({ from: `${month}-01`, to: monthEnd(month, to) }))
  const valuesOf = (key) => ranges.map((range) => metricValue(rowsByKey.get(key) ?? [], key, key, dataset, range).value)
  // A part's breakdown (`[key, label][]`, optional) = tooltip / table rows only; missing keys dropped.
  const breakdown = (subs = []) => subs.filter(([key]) => isMetricAvailable(key, dataset)).map(([key, name]) => ({ id: key, name, data: valuesOf(key) }))
  const series = parts.map(([key, name, color, subs]) => ({ id: key, name, color, data: valuesOf(key), parts: breakdown(subs) }))
  const totalKey = chart.group?.totalKey && isMetricAvailable(chart.group.totalKey, dataset) ? chart.group.totalKey : null
  const total = totalKey ? valuesOf(totalKey) : undefined
  const label = chart.group?.label ?? parts[0][1]

  const values = [...series.flatMap((s) => s.data), ...(total ?? [])]
  if (values.every((v) => v === null)) return { availability: 'UNAVAILABLE', data: null }
  const partialMonth = addDays(to, 1).slice(0, 7) === to.slice(0, 7) ? to.slice(0, 7) : null
  const notes = months.map((m) =>
    m === partialMonth ? `Ay hələ bitməyib — ${formatDisplayDate(to)}${chart.kind === 'SNAPSHOT' ? ' vəziyyəti' : '-dək'}` : null,
  )
  const data = monthlyChart({ months, notes, groups: [{ id: chart.id, label, series, total }] })
  const availability = values.some((v) => v === null) ? 'PARTIAL' : values.every((v) => v === 0) ? 'EMPTY' : 'SUCCESS'
  return { availability, data }
}

/** All the card charts from one getDailyMetrics result. */
export function buildCardCharts(rows, dataset, to) {
  const rowsByKey = new Map()
  for (const r of rows) {
    let list = rowsByKey.get(r.metricKey)
    if (!list) rowsByKey.set(r.metricKey, (list = []))
    list.push(r)
  }
  const months = cardChartMonths(rows, to)
  return { months, charts: CARD_CHARTS.map((c) => ({ ...c, ...buildCardChart(c, rowsByKey, months, dataset, to), period: cardChartPeriod(c, months) })) }
}
