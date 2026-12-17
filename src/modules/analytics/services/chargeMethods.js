import { CHARGE_METHODS } from '../registry/enums'
import { movementMonthsOf } from '../registry/lifecycleMetrics'
import { addDays, calendarDateOf, isWithin } from '../utils/dates'

/**
 * Charge analitikası (user, 13.12.2026): how subscriptions are paid — SMSRadar virtual balance,
 * operator (mobile) balance or the card account. Counts only SUCCESSFUL charges (the money was
 * taken; a failed attempt paid nothing), deduplicated by transaction ID like the Charges list,
 * so a method's number = the Charges list with that method + Uğurlu over the same days.
 * One charge = one subscription period; the amount is its AZN.
 */

const paidIn = (ds, q) =>
  ds.charges.filter((c) => c.status === 'SUCCESS' && (!q.service || c.service === q.service) && isWithin(calendarDateOf(c.chargedAt), q.from, q.to))

/**
 * Summary of the range:
 * - payments: per method { payments, amount, users } + total (methods' payments / amount sum to it);
 * - users by the methods they paid with: only one method (each) or several; the parts sum to the
 *   paying users (a user is in exactly one part). A method's `users` counts everyone who used it,
 *   so those overlap — the "several" part is why they add up to more than the total.
 */
export function chargeMethodSummary(ds, q) {
  const paid = paidIn(ds, q)
  const methods = Object.fromEntries(CHARGE_METHODS.map((m) => [m, { payments: 0, amount: 0, users: 0 }]))
  const usedBy = new Map() // userId → Set of methods
  for (const c of paid) {
    const m = methods[c.method]
    m.payments += 1
    m.amount += c.amount
    let set = usedBy.get(c.userId)
    if (!set) usedBy.set(c.userId, (set = new Set()))
    set.add(c.method)
  }
  const onlyOne = Object.fromEntries(CHARGE_METHODS.map((m) => [m, 0]))
  let several = 0
  for (const set of usedBy.values()) {
    for (const m of set) methods[m].users += 1
    if (set.size === 1) onlyOne[[...set][0]] += 1
    else several += 1
  }
  return {
    total: { payments: paid.length, amount: paid.reduce((n, c) => n + c.amount, 0), users: usedBy.size },
    methods,
    users: { total: usedBy.size, onlyOne, several },
  }
}

/**
 * Successful payments per method month by month: the last 12 months up to `to` (from the data's
 * first month). The last month runs to `to` (`partial` when it is not over). One pass over the
 * charges; each month = chargeMethodSummary of that month (tested).
 */
export function chargeMethodMonthly(ds, q) {
  const months = movementMonthsOf(q.to, ds.config.from)
  const byMonth = new Map(months.map((m) => [m, Object.fromEntries(CHARGE_METHODS.map((x) => [x, 0]))]))
  const from = `${months[0] ?? q.to.slice(0, 7)}-01`
  for (const c of ds.charges) {
    if (c.status !== 'SUCCESS' || (q.service && c.service !== q.service)) continue
    const day = calendarDateOf(c.chargedAt)
    if (day < from || day > q.to) continue
    byMonth.get(day.slice(0, 7))[c.method] += 1
  }
  const partialMonth = addDays(q.to, 1).slice(0, 7) === q.to.slice(0, 7) ? q.to.slice(0, 7) : null
  return {
    months: months.map((month) => {
      const counts = byMonth.get(month)
      return { month, partial: month === partialMonth, total: CHARGE_METHODS.reduce((n, m) => n + counts[m], 0), ...counts }
    }),
  }
}
