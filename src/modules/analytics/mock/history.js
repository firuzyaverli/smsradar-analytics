import { ERROR_CODE_LABELS } from '../registry/labels'
import { zonedTimeToUtc } from '../utils/dates'
import { initiatorOf, SINGLE_SUBSCRIPTION_SERVICES } from './generator'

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
 * Own PRNGs (one for Premium / İmtahan, one for cars / licenses): the main dataset (and every
 * panel's numbers) stays exactly the same.
 */

const DAY = 86_400_000
const MONTH = 30 * DAY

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
  const singleRng = createRng((config.seed ^ 0x51f15e) >>> 0)
  const multiRng = createRng((config.seed ^ 0x7e41c1) >>> 0)
  const fromMs = zonedTimeToUtc(config.from).getTime()
  const firstEvent = new Map()
  for (const e of ds.subscriptionEvents) if (!firstEvent.has(e.subscriptionId)) firstEvent.set(e.subscriptionId, e)
  const phoneOf = new Map(ds.users.map((u) => [u.userId, u.maskedPhone]))

  const events = []
  const charges = []
  let nextEvent = 1
  let nextCharge = 1
  const iso = (ms) => new Date(ms).toISOString()

  for (const sub of ds.subscriptions) {
    if (!HISTORY_SERVICES.includes(sub.service)) continue
    const createdMs = Date.parse(sub.createdAt)
    if (createdMs >= fromMs) continue
    const rng = SINGLE_SUBSCRIPTION_SERVICES.includes(sub.service) ? singleRng : multiRng
    const first = firstEvent.get(sub.subscriptionId)
    const finalStatus = first ? first.previousStatus : ds.statusOn(sub.subscriptionId, config.from)
    const everActive =
      finalStatus === 'ACTIVE' ||
      (finalStatus !== 'PENDING' &&
        (first?.eventType === 'SUBSCRIPTION_REACTIVATED' || (first?.eventType !== 'SUBSCRIPTION_ACTIVATED' && rng.chance(0.8))))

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
        method: rng.chance(0.6) ? 'BANK_CARD' : 'MOBILE_BALANCE',
        chargedAt: iso(ms),
        ...(errorCode ? { errorCode, errorMessage: ERROR_CODE_LABELS[errorCode] } : {}),
      })

    push('SUBSCRIPTION_CREATED', null, 'PENDING', createdMs)
    const span = fromMs - createdMs
    if (!everActive) {
      // Never activated: at most one change from Gözləmədə to the status at `from`.
      if (finalStatus !== 'PENDING') push(stopEventOf(finalStatus), 'PENDING', finalStatus, createdMs + Math.max(1000, Math.floor(span * rng.next())))
      continue
    }

    // Activated shortly after creation; then n periods, the cut points spread over the window.
    const activatedMs = createdMs + 1000 * rng.int(60, Math.max(60, Math.min(86_400, Math.floor(span / 4000))))
    const n = span > 30 * DAY ? rng.weighted(PERIOD_COUNT) : 1
    const cutCount = finalStatus === 'ACTIVE' ? 2 * (n - 1) : 2 * n - 1
    const cuts = Array.from({ length: cutCount }, () => activatedMs + (fromMs - activatedMs) * rng.next()).sort((a, b) => a - b)
    let prev = activatedMs
    const times = cuts.map((t) => (prev = Math.max(Math.round(t / 1000) * 1000, prev + 1000)))

    push('SUBSCRIPTION_ACTIVATED', 'PENDING', 'ACTIVE', activatedMs)
    let start = activatedMs
    let status = 'ACTIVE'
    times.forEach((t, k) => {
      if (k % 2 === 0) {
        // A stop: the last one lands on the status at `from`.
        const next = k === times.length - 1 ? finalStatus : rng.weighted(MIDDLE_STOP)
        for (let c = start; c < t; c += MONTH) charge(c, 'SUCCESS')
        if (next === 'NO_BALANCE' && t - 60_000 > start) charge(t - 60_000, 'FAILED', 'INSUFFICIENT_BALANCE')
        push(stopEventOf(next), 'ACTIVE', next, t)
        status = next
      } else {
        push('SUBSCRIPTION_REACTIVATED', status, 'ACTIVE', t)
        status = 'ACTIVE'
        start = t
      }
    })
    // Still active at `from`: its monthly charges up to then (the interval bills it afterwards).
    if (status === 'ACTIVE') for (let c = start; c < fromMs; c += MONTH) charge(c, 'SUCCESS')
  }

  events.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
  charges.sort((a, b) => a.chargedAt.localeCompare(b.chargedAt))
  return { events, charges }
}
