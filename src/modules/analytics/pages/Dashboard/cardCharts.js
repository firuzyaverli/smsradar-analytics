import { monthLabel, monthlyChart } from '../../charts/monthly'
import { CARD_CHART_COLORS } from '../../charts/palette'
import { movementMonthsOf } from '../../registry/lifecycleMetrics'
import { getMetric, isMetricAvailable } from '../../registry/metrics'
import { addDays, formatDisplayDate } from '../../utils/dates'
import { formatNumber } from '../../utils/format'
import { metricValue, servicePartsOf, VEHICLES_DELETED } from './cards'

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
  what: prefix === 'vehicles' ? 'aktiv və balans yoxdur abunəliklər (silinənlər ayrıca)' : prefix === 'licenses' ? 'aktiv, balans yoxdur və silinən abunəliklər' : 'aktiv, balans yoxdur və deaktiv abunəliklər',
  group: { label: 'Ümumi abunəliklər', totalKey: `${prefix}_total` },
  parts: servicePartsOf(prefix).map(([key, label], n) => [key, label, CARD_CHART_COLORS[id][n]]),
  // Avtomobillər: Silinən is not a part of Ümumi → its own tooltip row / table column, not stacked
  ...(prefix === 'vehicles' ? { outside: [VEHICLES_DELETED] } : {}),
})

const singleChart = (id, key, kind, what) => ({ id, title: getMetric(key).label, kind, what, parts: [[key, getMetric(key).label, CARD_CHART_COLORS[id][0]]] })

/** In the cards' order (cards.js); cards without a chart: HIDDEN_CARD_CHARTS. */
export const HIDDEN_CARD_CHARTS = ['premium_exam']

export const CARD_CHARTS = [
  // Two types of users: Aktiv and Silinmiş (account deleted by the month's end); Total = both.
  {
    id: 'users_total',
    title: getMetric('users_total').label,
    kind: 'SNAPSHOT',
    what: 'aktiv və silinmiş istifadəçilər',
    group: { label: 'Ümumi istifadəçilər', totalKey: 'users_total' },
    parts: [
      ['users_active', 'Aktiv istifadəçilər', CARD_CHART_COLORS.users_total[0]],
      ['users_inactive', 'Silinmiş istifadəçilər', CARD_CHART_COLORS.users_total[1]],
    ],
  },
  serviceChart('vehicles', 'vehicles', 'Avtomobillər'),
  serviceChart('licenses', 'licenses', 'Vəsiqələr'),
  serviceChart('premium', 'premium', 'Premium'),
  serviceChart('exam', 'exam', 'İmtahan'),
  // Total = Aktiv kart + Kartı silinmiş (users who ever added a card).
  {
    id: 'card_customers',
    title: getMetric('card_customers_total').label,
    kind: 'SNAPSHOT',
    what: 'aktiv və silinmiş kartlar',
    group: { label: 'Ümumi', totalKey: 'card_customers_total' },
    parts: [
      ['card_customers_active', 'Aktiv kart', CARD_CHART_COLORS.card_customers[0]],
      ['card_customers_deleted', 'Kartı silinmiş', CARD_CHART_COLORS.card_customers[1]],
    ],
  },
  // like the card (user, 14.12.2026): the chances, and the users who have them (not a part — another unit)
  { ...singleChart('lottery', 'lottery_chances_total', 'SNAPSHOT', 'loto şansları'), outside: [['lottery_users_total', 'Şansı olan istifadəçilər']] },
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
  singleChart('new_users', 'new_users', 'FLOW', 'yeni istifadəçilər'),
  singleChart('vehicle_additions', 'vehicle_additions', 'FLOW', 'yeni avtomobil əlavələri'),
  // Aktivləşən + Deaktiv olan in one chart (user request 09.12.2026): two cards, one chart, the
  // columns side by side (not stacked — neither is a part of a total).
  {
    id: 'subscription_flow',
    cards: ['activated', 'deactivated'],
    title: 'Aktivləşən və deaktiv olan abunəliklər',
    kind: 'FLOW',
    what: 'aktivləşən və deaktiv olan abunəliklər',
    sideBySide: true,
    parts: [
      ['activated_subscriptions', getMetric('activated_subscriptions').label, CARD_CHART_COLORS.activated[0]],
      ['deactivated_subscriptions', getMetric('deactivated_subscriptions').label, CARD_CHART_COLORS.deactivated[0]],
    ],
  },
]

/** The chart of a card (a chart may show several cards: `cards`); undefined for a hidden one. */
export const chartIdOfCard = (cardId) => CARD_CHARTS.find((c) => (c.cards ?? [c.id]).includes(cardId))?.id

/** Every metric the charts read. */
export const CARD_CHART_KEYS = [
  ...new Set(CARD_CHARTS.flatMap((c) => [...c.parts.flatMap((p) => [p[0], ...(p[3] ?? []).map((s) => s[0])]), ...(c.group?.totalKey ? [c.group.totalKey] : []), ...(c.outside ?? []).map((o) => o[0])])),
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

/** The month of `to` when `to` is not its last day ('YYYY-MM'), else null: its column is not a whole month. */
export const partialMonthOf = (to) => (addDays(to, 1).slice(0, 7) === to.slice(0, 7) ? to.slice(0, 7) : null)

/**
 * The charts do not follow the date filter's start (17.12.2026: "Son 7 gün" still shows a year) — said
 * above them, with the month that is not whole. `today` = the data's last day.
 */
export function cardChartsNote(to, today) {
  const month = partialMonthOf(to)
  const partial = !month ? '' : to === today ? ` ${monthLabel(month)}: ay davam edir, sütun ${formatDisplayDate(to)} tarixinədəkdir.` : ` ${monthLabel(month)}: ay tam deyil, sütun ${formatDisplayDate(to)} tarixinədəkdir.`
  return `Aylıq qrafiklər tarix filtrinin başlanğıcından asılı deyil: həmişə son tarixədək (${formatDisplayDate(to)}) son 12 ayı göstərir.${partial}`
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
  const available = chart.parts.filter(([key]) => isMetricAvailable(key, dataset))
  // No part in the dataset but its total is (e.g. Kart müştəriləri in Excel): the total alone.
  const totalOnly = available.length === 0 && chart.group?.totalKey && isMetricAvailable(chart.group.totalKey, dataset)
  const parts = totalOnly ? [[chart.group.totalKey, getMetric(chart.group.totalKey).label, chart.parts[0][2]]] : available
  if (parts.length === 0 || months.length === 0) return { availability: 'UNAVAILABLE', data: null }
  const ranges = months.map((month) => ({ from: `${month}-01`, to: monthEnd(month, to) }))
  const valuesOf = (key) => ranges.map((range) => metricValue(rowsByKey.get(key) ?? [], key, key, dataset, range).value)
  // A part's breakdown (`[key, label][]`, optional) = tooltip / table rows only; missing keys dropped.
  const breakdown = (subs = []) => subs.filter(([key]) => isMetricAvailable(key, dataset)).map(([key, name]) => ({ id: key, name, data: valuesOf(key) }))
  const series = parts.map(([key, name, color, subs]) => ({ id: key, name, color, data: valuesOf(key), parts: breakdown(subs) }))
  const totalKey = !totalOnly && chart.group?.totalKey && isMetricAvailable(chart.group.totalKey, dataset) ? chart.group.totalKey : null
  const total = totalKey ? valuesOf(totalKey) : undefined
  const label = chart.group?.label ?? parts[0][1]

  const values = [...series.flatMap((s) => s.data), ...(total ?? [])]
  if (values.every((v) => v === null)) return { availability: 'UNAVAILABLE', data: null }
  const partialMonth = partialMonthOf(to)
  const notes = months.map((m) =>
    m === partialMonth ? `Ay hələ bitməyib — ${formatDisplayDate(to)}${chart.kind === 'SNAPSHOT' ? ' vəziyyəti' : '-dək'}` : null,
  )
  // sideBySide: each part its own column (group); otherwise one stacked column per month.
  const groups = chart.sideBySide ? series.map((s) => ({ id: s.id, label: s.name, series: [s] })) : [{ id: chart.id, label, series, total }]
  // values outside the total (Avtomobillər Silinən): tooltip rows / table columns after the groups
  const outside = (chart.outside ?? []).filter(([key]) => isMetricAvailable(key, dataset)).map(([key, name]) => ({ name, data: valuesOf(key) }))
  const footer = outside.length ? (i) => outside.map((o) => ({ name: o.name, value: formatNumber(o.data[i]) })) : undefined
  const data = monthlyChart({ months, notes, groups, footer })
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
