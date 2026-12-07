import { demoHistoryFrom, fullPhoneOf, getDemoDataset } from '../../mock/generator'
import { generateSubscriptionHistory } from '../../mock/history'
import { LIFECYCLE_UNITS } from '../../registry/lifecycleMetrics'
import { dayBoundsUtc, zonedTimeToUtc } from '../../utils/dates'

/**
 * Input of the lifecycle analytics, built from the ONE SMSRadar base that every panel uses:
 * - users: { userId, phone (full, 994…), maskedPhone, registeredAt }
 * - subscriptions: { subscriptionId, userId, service, object: { display }, createdAt } (deleted ones too)
 * - events: subscription status changes { subscriptionId, userId, service, eventType,
 *   previousStatus, status, occurredAt, initiatedBy: 'USER' | 'ADMIN' | 'SYSTEM' } — the whole
 *   history, not only the panels' date range
 * - charges: { transactionId, subscriptionId, userId, service, status, chargedAt, errorCode? }
 * The backend provides exactly these (docs/analytics/SUBSCRIPTION_ANALYTICS.md §6); this file
 * turns them into access intervals, so the same counts come out of the same base.
 *
 * Access = the subscription is Aktiv (money taken). It ends when the status leaves Aktiv:
 * Balans yoxdur → NO_BALANCE (an ended period, a failed card charge and an insufficient balance
 * are all that one status); Deaktiv / Ləğv (deleted) → by the admin / call center
 * (ADMIN_DEACTIVATED) or by the user (USER_CANCELLED). A later Aktiv starts a new interval.
 */

/** Services of the analytics; each one's row (user / subscription): registry LIFECYCLE_UNITS. */
export const LIFECYCLE_SERVICES = Object.keys(LIFECYCLE_UNITS)
export { LIFECYCLE_UNITS }

/** End reason of an interval from the event that took the subscription out of Aktiv. */
export function endReasonOf(e) {
  if (e.status === 'NO_BALANCE') return 'NO_BALANCE'
  if (e.status === 'INACTIVE' || e.status === 'CANCELLED') return e.initiatedBy === 'ADMIN' ? 'ADMIN_DEACTIVATED' : 'USER_CANCELLED'
  return 'OTHER'
}

/** Access intervals of Premium / İmtahan subscriptions from their status events (any order). */
export function accessIntervalsOf(events) {
  const sorted = events.filter((e) => LIFECYCLE_SERVICES.includes(e.service)).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))
  const open = new Map()
  const intervals = []
  for (const e of sorted) {
    const current = open.get(e.subscriptionId)
    if (e.status === 'ACTIVE' && !current) {
      const i = {
        userId: e.userId,
        service: e.service,
        subscriptionId: e.subscriptionId,
        startMs: Date.parse(e.occurredAt),
        endMs: null,
        accessType: 'PAID',
        endReason: null,
        endReasonConfirmed: true,
        precision: 'SECOND',
      }
      open.set(e.subscriptionId, i)
      intervals.push(i)
    } else if (e.status !== 'ACTIVE' && current) {
      current.endMs = Date.parse(e.occurredAt)
      current.endReason = endReasonOf(e)
      open.delete(e.subscriptionId)
    }
  }
  return intervals
}

/**
 * The lifecycle dataset: users, access intervals, charges and coverage of every user + service.
 * `historyFrom` / `referenceDate` = the base's first and last day ('YYYY-MM-DD').
 */
export function lifecycleSourceOf({ users, subscriptions, events, charges, historyFrom, referenceDate, generatedAt }) {
  const rows = users.map((u) => ({ ...u, registeredAtMs: Date.parse(u.registeredAt) }))
  const subs = subscriptions
    .filter((s) => LIFECYCLE_SERVICES.includes(s.service))
    .map((s) => ({ subscriptionId: s.subscriptionId, userId: s.userId, service: s.service, display: s.object?.display ?? s.subscriptionId, createdAt: s.createdAt, createdAtMs: Date.parse(s.createdAt) }))
  const intervals = accessIntervalsOf(events)
  const ownCharges = charges
    .filter((c) => LIFECYCLE_SERVICES.includes(c.service))
    .map((c) => ({
      transactionId: c.transactionId,
      userId: c.userId,
      service: c.service,
      subscriptionId: c.subscriptionId,
      status: c.status,
      chargedAtMs: Date.parse(c.chargedAt),
      ...(c.errorCode ? { errorCode: c.errorCode } : {}),
    }))

  const bySubscription = new Map()
  const byUserService = new Map()
  const slot = (key) => {
    let v = byUserService.get(key)
    if (!v) byUserService.set(key, (v = { intervals: [], charges: [] }))
    return v
  }
  for (const i of intervals) slot(`${i.userId}|${i.service}`).intervals.push(i)
  for (const c of ownCharges) slot(`${c.userId}|${c.service}`).charges.push(c)
  const subSlot = (id) => {
    let v = bySubscription.get(id)
    if (!v) bySubscription.set(id, (v = { intervals: [], charges: [] }))
    return v
  }
  for (const i of intervals) subSlot(i.subscriptionId).intervals.push(i)
  for (const c of ownCharges) subSlot(c.subscriptionId).charges.push(c)
  const userById = new Map(rows.map((u) => [u.userId, u]))

  return {
    historyFrom,
    referenceDate,
    historyFromMs: zonedTimeToUtc(historyFrom).getTime(),
    endMs: dayBoundsUtc(referenceDate).end.getTime(),
    generatedAt,
    users: rows,
    userById,
    subscriptions: subs,
    intervals,
    charges: ownCharges,
    historyOf: (userId, service) => byUserService.get(`${userId}|${service}`) ?? { intervals: [], charges: [] },
    subscriptionHistoryOf: (subscriptionId) => bySubscription.get(subscriptionId) ?? { intervals: [], charges: [] },
    // The base keeps every user's whole history (from the registration), to the second.
    coverageOf: (userId) => {
      const u = userById.get(userId)
      return u ? { completeness: 'COMPLETE', coverageFromMs: u.registeredAtMs, coverageThroughMs: null, missingIntervals: [], timestampPrecision: 'SECOND' } : null
    },
  }
}

const demoCache = new Map()

/** DEMO base (the panels' dataset) + its pre-interval history, as the lifecycle input. Memoized. */
export function demoLifecycleSource(config) {
  const key = `${config.seed}|${config.version}|${config.from}|${config.to}|${config.baseUsers}`
  let src = demoCache.get(key)
  if (!src) {
    const ds = getDemoDataset(config)
    const history = generateSubscriptionHistory(ds, config)
    src = lifecycleSourceOf({
      users: ds.users.map((u) => ({ userId: u.userId, phone: fullPhoneOf(u.userId, u.maskedPhone).replace(/\D/g, ''), maskedPhone: u.maskedPhone, registeredAt: u.registeredAt })),
      subscriptions: ds.subscriptions,
      events: [...history.events, ...ds.subscriptionEvents],
      charges: [...history.charges, ...ds.charges],
      historyFrom: demoHistoryFrom(config),
      referenceDate: config.referenceDate,
      generatedAt: ds.generatedAt,
    })
    demoCache.set(key, src)
  }
  return src
}
