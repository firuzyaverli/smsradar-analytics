import { monthLabel, monthlyChart } from '../../charts/monthly'
import { CHARGE_STACK_ORDER, CHARGE_STATUS_COLORS, END_REASON_COLORS, FLOW_COLORS } from '../../charts/palette'
import { CHARGE_STATUS_LABELS } from '../../registry/labels'
import { formatDisplayDate } from '../../utils/dates'
import { formatSigned } from '../../utils/format'

/**
 * Ümumi panel event charts (Abunəlik statusları → Əməliyyatlar, Charge əməliyyatları): the last
 * 12 months, per month only what happened IN that month — each chart its own events.
 * Input: getDashboardMonthly().data.months. Pure → unit-tested.
 */

const CHANGE_COLOR = '#475569'

/** Card subtitle: what a column means + the months shown ("Yanvar 2026 – Dekabr 2026"). */
export function monthlyPeriod(what, months) {
  if (months.length === 0) return what
  return `Hər ay: ${what} · ${monthLabel(months[0].month)} – ${monthLabel(months.at(-1).month)}`
}

/** "Ay hələ bitməyib — 03.12.2026-dək" under the title of a month that is not over. */
const notesOf = (months, to) => months.map((m) => (m.partial ? `Ay hələ bitməyib — ${formatDisplayDate(to)}-dək` : null))

/** One series per category of a group; `pick(month)` → that month's counts. */
const series = (months, pick, cats) => cats.map(([id, name, color]) => ({ id, name, color, data: months.map((m) => pick(m)[id]) }))

/** Footer row: the net change of a month (gained − lost) with its sign. */
const changeFooter = (name, net) => (i) => [{ color: CHANGE_COLOR, name, value: formatSigned(net[i]) }]

/**
 * A subscription service (Avtomobillər, Premium, İmtahan, Vəsiqələr): per month "Aktiv olan"
 * (Yeni / Qayıdan) and "Deaktiv olan" (Silinib / Balans yoxdur) columns; the footer = the change of
 * the active subscriptions (= Δ `<service>_active`).
 */
export function subscriptionMonthly(months, to, service) {
  const pick = (m) => m.subscriptions[service]
  const net = months.map((m) => {
    const c = pick(m)
    return c.NEW + c.RETURNING - c.DELETED - c.NO_BALANCE
  })
  return monthlyChart({
    months: months.map((m) => m.month),
    notes: notesOf(months, to),
    groups: [
      {
        id: 'ACTIVATED',
        label: 'Aktiv olan',
        series: series(months, pick, [
          ['NEW', 'Yeni', FLOW_COLORS.NEW],
          ['RETURNING', 'Qayıdan', FLOW_COLORS.RETURNING],
        ]),
      },
      {
        id: 'DEACTIVATED',
        label: 'Deaktiv olan',
        series: series(months, pick, [
          ['DELETED', 'Silinib', END_REASON_COLORS.USER_CANCELLED],
          ['NO_BALANCE', 'Balans yoxdur', END_REASON_COLORS.NO_BALANCE],
        ]),
      },
    ],
    footer: changeFooter('Aktivlərdə dəyişmə', net),
  })
}

/** Charge attempts of the month: Uğurlu / Uğursuz stacked in one column. */
export function chargesMonthly(months, to) {
  return monthlyChart({
    months: months.map((m) => m.month),
    notes: notesOf(months, to),
    groups: [
      {
        id: 'CHARGES',
        label: 'Charge cəhdləri',
        series: series(
          months,
          (m) => m.charges,
          CHARGE_STACK_ORDER.map((s) => [s, CHARGE_STATUS_LABELS[s], CHARGE_STATUS_COLORS[s]]),
        ),
      },
    ],
  })
}
