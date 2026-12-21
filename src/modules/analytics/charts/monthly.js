import { addDays, formatDisplayDate } from '../utils/dates'
import { formatNumber } from '../utils/format'

/** Month-by-month chart data (Abunəlik analitikası, Ümumi panel): month labels + the chart model. */

const MONTH_NAMES = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun', 'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr']
const MONTH_SHORT = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'İyn', 'İyl', 'Avq', 'Sen', 'Okt', 'Noy', 'Dek']

/** '2026-03' → 'Mart 2026' (also the tooltip / table heading of a month — no dates). */
export const monthLabel = (month) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`

/** The month of `to` when `to` is not its last day ('YYYY-MM'), else null: its column is not a whole month. */
export const partialMonthOf = (to) => (addDays(to, 1).slice(0, 7) === to.slice(0, 7) ? to.slice(0, 7) : null)
/** "Dekabr 2026: ay davam edir, sütun 21.12.2026 tarixinədəkdir."; '' when the last month is whole. `today` = the data's last day. */
export function partialMonthNote(to, today) {
  const month = partialMonthOf(to)
  return month ? `${monthLabel(month)}: ${to === today ? 'ay davam edir' : 'ay tam deyil'}, sütun ${formatDisplayDate(to)} tarixinədəkdir.` : ''
}

/** '2026-03' → "Mar '26" (axis). */
export const monthShortLabel = (month) => `${MONTH_SHORT[Number(month.slice(5, 7)) - 1]} '${month.slice(2, 4)}`
/**
 * Axis labels of a month range, short enough that none is hidden as overlapping:
 * one year → month names only ('Yan', 'Fev' …; the year is in the chart subtitle);
 * several years → the year only on the first month and on each January ("Noy '25", 'Dek', "Yan '26" …).
 */
export const monthAxisLabels = (months) => {
  const multiYear = months.some((m) => m.slice(0, 4) !== months[0].slice(0, 4))
  return months.map((m, i) => (multiYear && (i === 0 || m.slice(5, 7) === '01') ? monthShortLabel(m) : MONTH_SHORT[Number(m.slice(5, 7)) - 1]))
}

const count = (name, value, extra) => ({ name, value: formatNumber(value), ...extra })

/**
 * Data of a month-by-month chart:
 * - months / categories (axis labels) / titles (month names: tooltip, table, month picker)
 * - groups: [{ id, label, series, total? }] — one column per group in a month, its series stacked;
 *   `total` (optional, per month) = the group's own total instead of the sum of its series;
 *   a series' `parts` (optional, [{ id, name, data }]) = its breakdown, not drawn: indented rows
 *   under the series in the tooltip and its own table columns ("Uğurlu: 3 AZN")
 * - series (flat, drawn), chips (listable per month = series + extras), tooltip(i), table
 * - drillOf(id, i) = the drill-down of chip `id` in month i
 * `notes` (optional) = a muted line under a month's tooltip title (e.g. the month is not over).
 * `footer(i)` (optional) = extra tooltip rows after the groups; a row's `columns` ([name, value][])
 * are its table columns (default: one column, name / value).
 * Day-by-day charts pass their own `categories` / `titles` and `periodHeader` ('Gün').
 */
export function monthlyChart({ months, categories = monthAxisLabels(months), titles = months.map(monthLabel), periodHeader = 'Ay', groups, extras = [], footer, notes, drillOf }) {
  const series = groups.flatMap((g) => g.series.map((s) => ({ ...s, group: g.id })))
  // A group's total: its own numbers (`total`) or the sum of its parts; a missing part → no total.
  const sum = (g, i) => (g.total ? g.total[i] : g.series.some((s) => s.data[i] === null) ? null : g.series.reduce((n, s) => n + s.data[i], 0))
  const single = (g) => g.series.length === 1 && g.series[0].name === g.label
  const partRows = (s, i, indent) => (s.parts ?? []).map((p) => count(p.name, p.data[i], { indent }))
  /** A group = its total, then its parts indented; a one-part group named like its part = one row. */
  const groupRows = (i) =>
    groups.flatMap((g) =>
      single(g)
        ? [count(g.label, g.series[0].data[i], { color: g.series[0].color, strong: true }), ...partRows(g.series[0], i, 1)]
        : [
            count(g.label, sum(g, i), { strong: true }),
            ...g.series.flatMap((s) => [count(s.name, s.data[i], { color: s.color, indent: 1 }), ...partRows(s, i, 2)]),
          ],
    )
  const footerOf = (i) => (footer ? footer(i) : [])
  const footerCols = (i) => footerOf(i).flatMap((r) => r.columns ?? [[r.name, r.value]])
  const partCols = (s) => (s.parts ?? []).map((p) => [`${s.name}: ${p.name}`, (i) => p.data[i]])
  const cols = groups.flatMap((g) =>
    single(g)
      ? [[g.label, (i) => g.series[0].data[i]], ...partCols(g.series[0])]
      : [[g.label, (i) => sum(g, i)], ...g.series.flatMap((s) => [[`${g.label}: ${s.name}`, (i) => s.data[i]], ...partCols(s)])],
  )
  return {
    months,
    categories,
    titles,
    notes,
    stacked: true,
    groups,
    series,
    chips: [...series, ...extras],
    drillOf,
    tooltip: (i) => [...groupRows(i), ...footerOf(i).map((r, n) => ({ name: r.name, value: r.value, color: r.color, strong: true, divider: n === 0 }))],
    table: {
      columns: [periodHeader, ...cols.map((c) => c[0]), ...(months.length > 0 ? footerCols(0) : []).map((c) => c[0])],
      rows: months.map((_m, i) => [titles[i], ...cols.map((c) => formatNumber(c[1](i))), ...footerCols(i).map((c) => c[1])]),
    },
  }
}

