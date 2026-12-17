import { ERROR_CODE_LABELS } from '../registry/labels'
import { zonedTimeToUtc } from '../utils/dates'
import { CHARGE_AMOUNTS, initiatorOf, PERIOD_DAYS } from './generator'

const HISTORY_SERVICES = ['PREMIUM', 'EXAM', 'VEHICLES', 'LICENSES']
import { createRng } from './prng'

/**
 * DEMO subscription history BEFORE the daily interval (`config.from`) for every subscription
 * created earlier (Premium, İmtahan, Avtomobil, Vəsiqələr). The main generator gives those subscriptions only a status on
 * the day before `from`; the real base has their whole history, and the lifecycle analytics
 * needs it. Here it is drawn consistently with what the main dataset already says:
 * - the last status before `from` = the subscription's status at the start of the interval;
 * - a subscription the interval re-activates (SUBSCRIPTION_REACTIVATED) was active before, one it
 *   activates (SUBSCRIPTION_ACTIVATED) never was;
 * - Premium / İmtahan have one subscription per user here, so periods never overlap; a user's
 *   car / license subscriptions are independent (several may be active at once).
 * - real billing: an Aktiv period is charged every 30 days from its start; Balans yoxdur comes
 *   only at a period charge that failed; a period still Aktiv at `from` lines up with its first
 *   charge in the interval (1 AZN per 30 days; licenses per 90 days).
 * Own PRNG per subscription: the main dataset (and every panel's numbers) stays exactly the same, and
 * the history never changes as days pass (it does not look at what happens later, user 18.12.2026).
 */

const DAY = 86_400_000

/** SMSRadar virtual balance, operator balance or card account. */
const HISTORY_METHODS = [
  ['BANK_CARD', 50],
  ['MOBILE_BALANCE', 35],
  ['VIRTUAL_BALANCE', 15],
]

/** How many activity periods a pre-interval subscription had (re-activations in between). */
const PERIOD_COUNT = [
  [1, 55],
  [2, 30],
  [3, 15],
]
/** A stop in the middle of the history: Balans yoxdur or deactivated (user / admin). */
const MIDDLE_STOP = [
  ['NO_BALANCE', 55],
  ['INACTIVE', 45],
]

const stopEventOf = (status) => (status === 'CANCELLED' ? 'SUBSCRIPTION_CANCELLED' : 'SUBSCRIPTION_DEACTIVATED')

export function generateSubscriptionHistory(ds, config) {
  const fromMs = zonedTimeToUtc(config.from).getTime()
  const firstEvent = new Map()
  for (const e of ds.subscriptionEvents) if (!firstEvent.has(e.subscriptionId)) firstEvent.set(e.subscriptionId, e)
  const phoneOf = new Map(ds.users.map((u) => [u.userId, u.maskedPhone]))
  // An account deleted before `from`: its subscriptions were deleted at that moment (user, 10.12.2026).
  const deletedMsOf = new Map(ds.users.filter((u) => u.deletedAt && Date.parse(u.deletedAt) < fromMs).map((u) => [u.userId, Date.parse(u.deletedAt)]))
  const firstCharge = new Map()
  for (const c of ds.charges) if (!firstCharge.has(c.subscriptionId)) firstCharge.set(c.subscriptionId, Date.parse(c.chargedAt))

  const events = []
  const charges = []
  let nextEvent = 1
  let nextCharge = 1
  const iso = (ms) => new Date(ms).toISOString()

  for (const sub of ds.subscriptions) {
    if (!HISTORY_SERVICES.includes(sub.service)) continue
    const createdMs = Date.parse(sub.createdAt)
    if (createdMs >= fromMs) continue
    const rng = createRng((config.seed ^ Math.imul(Number(sub.subscriptionId) + 4241, 0x9e3779b1)) >>> 0)
    const MONTH = PERIOD_DAYS[sub.service] * DAY // one paid period
    const first = firstEvent.get(sub.subscriptionId)
    const finalStatus = first ? first.previousStatus : ds.statusOn(sub.subscriptionId, config.from)
    // the base's own value: a later return is then a re-activation, otherwise the first activation
    const everActive = ds.parts.subById.get(sub.subscriptionId).activeBefore

    const maskedPhone = phoneOf.get(sub.userId)
    const push = (eventType, previousStatus, status, ms) => {
      const occurredAt = iso(ms)
      events.push({
        eventId: `HEVT-${String(nextEvent++).padStart(7, '0')}`,
        subscriptionId: sub.subscriptionId,
        userId: sub.userId,
        maskedPhone,
        service: sub.service,
        object: sub.object,
        eventType,
        previousStatus,
        status,
        occurredAt,
        initiatedBy: eventType === 'SUBSCRIPTION_CREATED' ? 'USER' : initiatorOf({ subscriptionId: sub.subscriptionId, eventType, status, occurredAt }),
      })
    }
    const charge = (ms, status, errorCode) =>
      charges.push({
        transactionId: `HCHG-${String(nextCharge++).padStart(7, '0')}`,
        subscriptionId: sub.subscriptionId,
        userId: sub.userId,
        maskedPhone,
        service: sub.service,
        status,
        method: rng.weighted(HISTORY_METHODS),
        chargedAt: iso(ms),
        amount: CHARGE_AMOUNTS[sub.service],
        ...(errorCode ? { errorCode, errorMessage: ERROR_CODE_LABELS[errorCode] } : {}),
      })

    push('SUBSCRIPTION_CREATED', null, 'PENDING', createdMs)
    const deletedMs = deletedMsOf.get(sub.userId)
    // the history ends when the account was deleted (its last stop is that moment)
    const endMs = deletedMs ?? fromMs
    const span = endMs - createdMs
    if (!everActive) {
      // Never activated: at most one change from Gözləmədə to the status at `from`.
      const t = createdMs + Math.max(1000, Math.floor(span * rng.next()))
      if (finalStatus !== 'PENDING') push(stopEventOf(finalStatus), 'PENDING', finalStatus, deletedMs ?? t)
      continue
    }

    // Activated shortly after creation; then n periods, the cut points spread over the window.
    let activatedMs = createdMs + 1000 * rng.int(60, Math.max(60, Math.min(86_400, Math.floor(span / 4000))))
    // a vehicle has one period here: a deleted vehicle never comes back (stops in between would be deletions)
    const drawn = span > 30 * DAY ? rng.weighted(PERIOD_COUNT) : 1
    const n = sub.service === 'VEHICLES' ? 1 : drawn
    const cutCount = finalStatus === 'ACTIVE' ? 2 * (n - 1) : 2 * n - 1
    const cuts = Array.from({ length: cutCount }, () => activatedMs + (endMs - activatedMs) * rng.next()).sort((a, b) => a - b)
    let prev = activatedMs
    const times = cuts.map((t) => (prev = Math.max(Math.round(t / 1000) * 1000, prev + 1000)))
    if (deletedMs !== undefined && times.length) times[times.length - 1] = Math.max(deletedMs, times.length > 1 ? times[times.length - 2] + 1000 : activatedMs + 1000)
    // Still Aktiv at `from`: its last period starts a whole number of 30 days before the first
    // charge in the interval (the start moves later, never past the stop before it).
    // (only a charge of that same period: before the subscription's first status change in the interval)
    const next = firstCharge.get(sub.subscriptionId)
    if (finalStatus === 'ACTIVE' && next !== undefined && (!first || next <= Date.parse(first.occurredAt))) {
      const last = times.length ? times[times.length - 1] : activatedMs
      const k = Math.floor((next - last) / MONTH)
      if (k >= 1 && next - k * MONTH < fromMs) {
        const snapped = next - k * MONTH
        if (times.length) times[times.length - 1] = snapped
        else activatedMs = snapped
      }
    }

    push('SUBSCRIPTION_ACTIVATED', 'PENDING', 'ACTIVE', activatedMs)
    let start = activatedMs
    let status = 'ACTIVE'
    // Vəsiqələr (user, 14.12.2026): a deactivated license is deleted ~5 minutes later and never comes
    // back — a stop in between can only be Balans yoxdur (at a failed renewal); one that cannot be
    // is dropped together with the return after it.
    const deletesOnStop = sub.service === 'LICENSES'
    let skipReturn = false
    times.forEach((cut, k) => {
      let t = cut
      if (k % 2 === 1 && skipReturn) {
        skipReturn = false
        return
      }
      if (k % 2 === 0) {
        // A stop: the last one lands on the status at `from`.
        const last = k === times.length - 1
        let stop = last ? finalStatus : deletesOnStop ? 'NO_BALANCE' : rng.weighted(MIDDLE_STOP)
        if (deletesOnStop && !last && t - start < MONTH) {
          skipReturn = true
          return
        }
        // Balans yoxdur only at a 30-day charge that failed: the stop moves back to that charge.
        const due = start + Math.max(1, Math.floor((t - start) / MONTH)) * MONTH
        if (stop === 'NO_BALANCE' && due <= t) t = due
        else if (stop === 'NO_BALANCE' && k !== times.length - 1) stop = 'INACTIVE' // stopped before the first renewal: by the user
        for (let c = start; c < t; c += MONTH) charge(c, 'SUCCESS')
        if (stop === 'NO_BALANCE' && t - 60_000 > start) charge(t - 60_000, 'FAILED', 'INSUFFICIENT_BALANCE')
        push(stopEventOf(stop), 'ACTIVE', stop, t)
        status = stop
      } else {
        push('SUBSCRIPTION_REACTIVATED', status, 'ACTIVE', t)
        status = 'ACTIVE'
        start = t
      }
    })
    // Still active at `from`: its monthly charges up to then (the interval bills it afterwards).
    if (status === 'ACTIVE') for (let c = start; c < fromMs; c += MONTH) charge(c, 'SUCCESS')
  }

  // ISO instants of one format: code-point order = chronological (localeCompare is far slower).
  events.sort((a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0))
  charges.sort((a, b) => (a.chargedAt < b.chargedAt ? -1 : a.chargedAt > b.chargedAt ? 1 : 0))
  return { events, charges }
}
