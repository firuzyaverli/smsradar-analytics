import { DELETED_STATUSES, isActivation, isDeactivation, isLotteryChance } from '../mock/generator'
import { SERVICES } from '../registry/enums'
import { movementMonthsOf } from '../registry/lifecycleMetrics'
import { addDays } from '../utils/dates'

/**
 * Ümumi panel monthly charts: the last 12 calendar months up to `to` (its month runs up to `to`),
 * per month only what happened IN that month — never a month-end snapshot. Every number comes
 * from the same DEMO base as the daily metrics, so a month's flows add up to the change of the
 * matching snapshot (tested):
 * - subscriptions[service]: activations NEW (first) / RETURNING (again), deactivations DELETED
 *   (Deaktiv / Ləğv edilib) / NO_BALANCE — NEW + RETURNING − DELETED − NO_BALANCE = Δ `<service>_active`
 * - cardCustomers: first card added (Δ `card_customers_total`), lotteryChances: successful Premium
 *   payments (Δ `lottery_chances_total`), premiumExam: users who became STARTED / stopped STOPPED
 *   being active in both (Δ `premium_exam_active_users`)
 * - newUsers, vehicleAdditions, charges (SUCCESS / FAILED): the month's events.
 * Months before the dataset start are left out (no data, not zero).
 */

const emptyMonth = () => ({
  subscriptions: Object.fromEntries(SERVICES.map((s) => [s, { NEW: 0, RETURNING: 0, DELETED: 0, NO_BALANCE: 0 }])),
  cardCustomers: 0,
  lotteryChances: 0,
  premiumExam: { STARTED: 0, STOPPED: 0 },
  newUsers: 0,
  vehicleAdditions: 0,
  charges: { SUCCESS: 0, FAILED: 0 },
})

/** Activation / deactivation category of a status event (null = neither). */
function subscriptionCategory(e) {
  if (isActivation(e)) return e.eventType === 'SUBSCRIPTION_REACTIVATED' ? 'RETURNING' : 'NEW'
  if (isDeactivation(e)) return DELETED_STATUSES.includes(e.status) ? 'DELETED' : 'NO_BALANCE'
  return null
}

const cache = new WeakMap()
const dailyCache = new WeakMap()

/**
 * The dataset's events counted per Baku day (same shape as a month), built once per dataset from
 * the generator's per-day groups (`entitiesByDay`): a month is then the sum of its days up to `to`.
 */
function dailyCounts(ds) {
  let byDay = dailyCache.get(ds)
  if (byDay) return byDay
  byDay = new Map()
  const day = (date) => {
    let c = byDay.get(date)
    if (!c) byDay.set(date, (c = emptyMonth()))
    return c
  }
  const { users, additions, events, charges } = ds.entitiesByDay
  for (const [date, list] of events) {
    for (const e of list) {
      const category = subscriptionCategory(e)
      if (category) day(date).subscriptions[e.service][category] += 1
    }
  }
  for (const [date, list] of users) day(date).newUsers += list.length
  for (const u of ds.users) if (u.cardFirstAt) day(u.cardFirstAt).cardCustomers += 1
  for (const [date, list] of charges) {
    const d = day(date)
    for (const c of list) {
      d.charges[c.status] += 1
      if (isLotteryChance(c)) d.lotteryChances += 1
    }
  }
  for (const [date, list] of additions) day(date).vehicleAdditions += list.length
  for (const c of ds.premiumExamChanges) day(c.date).premiumExam[c.change] += 1
  dailyCache.set(ds, byDay)
  return byDay
}

/** Adds counts `b` into `a` (same shape). */
function addInto(a, b) {
  for (const [k, v] of Object.entries(b)) {
    if (typeof v === 'number') a[k] += v
    else addInto(a[k], v)
  }
}

/** Months data of `ds` up to `to` (a date inside the dataset). Memoized per dataset and date. */
export function dashboardMonthly(ds, to) {
  let byTo = cache.get(ds)
  if (!byTo) cache.set(ds, (byTo = new Map()))
  let out = byTo.get(to)
  if (!out) byTo.set(to, (out = build(ds, to)))
  return out
}

function build(ds, to) {
  const from = ds.config.from
  const byDay = dailyCounts(ds)
  const months = movementMonthsOf(to, from).map((month) => {
    const counts = emptyMonth()
    // The month's days inside [dataset start, to].
    const first = `${month}-01` < from ? from : `${month}-01`
    for (let d = first; d <= to && d.slice(0, 7) === month; d = addDays(d, 1)) {
      const c = byDay.get(d)
      if (c) addInto(counts, c)
    }
    return { month, ...counts }
  })
  // The last month is not over when `to` is not its last day.
  const partialMonth = addDays(to, 1).slice(0, 7) === to.slice(0, 7) ? to.slice(0, 7) : null
  return { to, months: months.map((m) => ({ ...m, partial: m.month === partialMonth })) }
}
