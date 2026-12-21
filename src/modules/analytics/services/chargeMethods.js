import { AUTO_REPORT_SERVICE } from '../registry/autoReportMetrics'
import { CHARGE_METHODS } from '../registry/enums'
import { movementMonthsOf } from '../registry/lifecycleMetrics'
import { fullPhoneOf } from '../mock/generator'
import { addDays, calendarDateOf, isWithin } from '../utils/dates'
import { idContains, matchesFullPhone, sortRows } from './detailQueries'

/**
 * Charge analitikası (user, 13.12.2026): how subscriptions are paid — SMSRadar virtual balance,
 * operator (mobile) balance or the card account. Counts only SUCCESSFUL charges (the money was
 * taken; a failed attempt paid nothing), deduplicated by transaction ID like the Charges list,
 * so a method's number = the Charges list with that method + Uğurlu over the same days.
 * One charge = one subscription period; the amount is its AZN.
 *
 * Avto hesabat (user, 21.12.2026): a one-time payment (3 / 6 AZN), not a subscription, but paid with the
 * same methods — its successful payments count too, as the "service" AUTO_REPORT.
 */

/** Calls `fn(payment, day)` for each successful payment of [from, to]: subscription charges, then reports. */
function eachPaid(ds, { service, from, to }, fn) {
  // the charges start at the data's first day; older reports would stand alone before it
  const first = from < ds.config.from ? ds.config.from : from
  if (service !== AUTO_REPORT_SERVICE) {
    for (const c of ds.charges) {
      if (c.status !== 'SUCCESS' || (service && c.service !== service)) continue
      const day = calendarDateOf(c.chargedAt)
      if (isWithin(day, first, to)) fn(c, day)
    }
  }
  if (!service || service === AUTO_REPORT_SERVICE) {
    for (const r of ds.autoReports) {
      if (r.status !== 'SUCCESS') continue
      const day = calendarDateOf(r.attemptedAt)
      if (isWithin(day, first, to)) fn({ userId: r.userId, maskedPhone: r.maskedPhone, method: r.method, amount: r.amount, chargedAt: r.attemptedAt }, day)
    }
  }
}

const paidIn = (ds, q) => {
  const out = []
  eachPaid(ds, q, (c) => out.push(c))
  return out
}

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

const PAYER_SORT = {
  userId: (r) => r.userId,
  firstPaidAt: (r) => r.firstPaidAt,
  lastPaidAt: (r) => r.lastPaidAt,
  // digit strings compare numerically
  payments: (r) => String(r.payments),
  ...Object.fromEntries(CHARGE_METHODS.map((m) => [m, (r) => String(r[m])])),
}

/**
 * The paying users behind a number of the users card, one row each. `part`: 'all' = every paying
 * user, a method = all their payments with it, 'several' = at least two methods, `WITH_<method>` =
 * at least one payment with it (whatever else they used) — so the total of each part =
 * chargeMethodSummary's `users`, and of WITH_<method> = its `methods[method].users` (tested). Search = user ID / phone.
 */
export function chargeMethodUsers(ds, q) {
  const byUser = new Map()
  for (const c of paidIn(ds, q)) {
    let r = byUser.get(c.userId)
    if (!r) {
      r = { userId: c.userId, phone: fullPhoneOf(c.userId, c.maskedPhone).replace(/\D/g, ''), payments: 0, firstPaidAt: c.chargedAt, lastPaidAt: c.chargedAt }
      for (const m of CHARGE_METHODS) r[m] = 0
      byUser.set(c.userId, r)
    }
    r.payments += 1
    r[c.method] += 1
    if (c.chargedAt < r.firstPaidAt) r.firstPaidAt = c.chargedAt
    if (c.chargedAt > r.lastPaidAt) r.lastPaidAt = c.chargedAt
  }
  const inPart = (r) => {
    if (q.part === 'all') return true
    if (q.part === 'several') return CHARGE_METHODS.filter((m) => r[m] > 0).length > 1
    if (q.part.startsWith('WITH_')) return r[q.part.slice(5)] > 0
    return r[q.part] === r.payments
  }
  const term = q.search?.trim()
  const rows = [...byUser.values()].filter((r) => inPart(r) && (!term || idContains(r.userId, term) || matchesFullPhone(r.phone, term)))
  const sorted = sortRows(rows, PAYER_SORT[q.sortBy] ?? PAYER_SORT.lastPaidAt, q.sortOrder ?? 'desc', (r) => r.userId)
  const start = (q.page - 1) * q.pageSize
  return { rows: sorted.slice(start, start + q.pageSize), total: rows.length }
}

/**
 * Paying users per method month by month (`total` = all paying users of the month, each counted once;
 * a user of several methods is in each of them, so the methods may add up to more): the last 12 months up to `to` (from the data's
 * first month). The last month runs to `to` (`partial` when it is not over). One pass over the
 * charges; each month = chargeMethodSummary of that month (tested).
 */
export function chargeMethodMonthly(ds, q) {
  const months = movementMonthsOf(q.to, ds.config.from)
  const byMonth = new Map(months.map((m) => [m, Object.fromEntries(['total', ...CHARGE_METHODS].map((x) => [x, new Set()]))]))
  const from = `${months[0] ?? q.to.slice(0, 7)}-01`
  eachPaid(ds, { service: q.service, from, to: q.to }, (c, day) => {
    const users = byMonth.get(day.slice(0, 7))
    users[c.method].add(c.userId)
    users.total.add(c.userId)
  })
  const partialMonth = addDays(q.to, 1).slice(0, 7) === q.to.slice(0, 7) ? q.to.slice(0, 7) : null
  return {
    months: months.map((month) => {
      const counts = Object.fromEntries(Object.entries(byMonth.get(month)).map(([k, users]) => [k, users.size]))
      return { month, partial: month === partialMonth, ...counts }
    }),
  }
}
