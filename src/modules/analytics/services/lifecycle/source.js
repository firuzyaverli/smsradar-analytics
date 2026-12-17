import { demoHistoryFrom, demoKeyOf, fullPhoneOf, getDemoDataset } from '../../mock/generator'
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
 * The backend provides exactly these (docs/analytics/PROJECT_STATE.md §6); this file
 * turns them into access intervals, so the same counts come out of the same base.
 *
 * Access = the subscription is Aktiv (money taken). It ends when the status leaves Aktiv:
 * Balans yoxdur → NO_BALANCE (an ended period, a failed card charge and an insufficient balance
 * are all that one status); Deaktiv / Ləğv (deleted) → by the admin / call center
 * (ADMIN_DEACTIVATED) or by the user (USER_CANCELLED). A later Aktiv starts a new interval.
 */

/** ISO instants of one format: code-point order = chronological (localeCompare is far slower). */
const byOccurredAt = (a, b) => (a.occurredAt < b.occurredAt ? -1 : a.occurredAt > b.occurredAt ? 1 : 0)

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
  const sorted = events.filter((e) => LIFECYCLE_SERVICES.includes(e.service)).sort(byOccurredAt)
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

/** Statuses of a subscription that is still on: Aktiv + Balans yoxdur (Gözləmədə too) — as the panels' cards. */
const OPEN_STATUSES = new Set(['ACTIVE', 'NO_BALANCE', 'PENDING'])

/**
 * Open spans of Premium / İmtahan subscriptions: from the status entering Aktiv / Balans yoxdur /
 * Gözləmədə until it leaves them (Deaktiv / Ləğv). Balans yoxdur ↔ Aktiv moves keep one span.
 */
export function openSpansOf(events) {
  const sorted = events.filter((e) => LIFECYCLE_SERVICES.includes(e.service)).sort(byOccurredAt)
  const open = new Map()
  const spans = []
  for (const e of sorted) {
    const current = open.get(e.subscriptionId)
    if (OPEN_STATUSES.has(e.status) && !current) {
      const s = { userId: e.userId, service: e.service, subscriptionId: e.subscriptionId, startMs: Date.parse(e.occurredAt), endMs: null }
      open.set(e.subscriptionId, s)
      spans.push(s)
    } else if (!OPEN_STATUSES.has(e.status) && current) {
      current.endMs = Date.parse(e.occurredAt)
      open.delete(e.subscriptionId)
    }
  }
  return spans
}

/**
 * The lifecycle dataset: users, access intervals, charges and coverage of every user + service.
 * `historyFrom` / `referenceDate` = the base's first and last day ('YYYY-MM-DD').
 * Each service's histories are built on first use (a tab reads one service; the base has hundreds
 * of thousands of events and charges, most of them of other services). A stable sort keeps one
 * service's items in the same order as in the whole list, so the result is the same.
 */
export function lifecycleSourceOf({ users, subscriptions, events, charges, historyFrom, referenceDate, generatedAt }) {
  const rows = users.map((u) => ({ ...u, registeredAtMs: Date.parse(u.registeredAt) }))
  const subs = subscriptions
    .filter((s) => LIFECYCLE_SERVICES.includes(s.service))
    .map((s) => ({ subscriptionId: s.subscriptionId, userId: s.userId, service: s.service, display: s.object?.display ?? s.subscriptionId, createdAt: s.createdAt, createdAtMs: Date.parse(s.createdAt) }))
  const serviceOfSubscription = new Map(subs.map((s) => [s.subscriptionId, s.service]))
  const ownCharge = (c) => {
    const out = { transactionId: c.transactionId, userId: c.userId, service: c.service, subscriptionId: c.subscriptionId, status: c.status, chargedAtMs: Date.parse(c.chargedAt) }
    if (c.errorCode) out.errorCode = c.errorCode
    return out
  }
  // the raw items of each service, in their original order
  const rawByService = Object.fromEntries(LIFECYCLE_SERVICES.map((service) => [service, { events: [], charges: [] }]))
  for (const e of events) rawByService[e.service]?.events.push(e)
  for (const c of charges) rawByService[c.service]?.charges.push(c)

  const EMPTY = { intervals: [], charges: [], openSpans: [] }
  const built = new Map()
  /** userId → history and subscriptionId → history of one service (built once). */
  const historiesOf = (service) => {
    let h = built.get(service)
    if (h) return h
    const raw = rawByService[service]
    h = { byUser: new Map(), bySubscription: new Map(), intervals: accessIntervalsOf(raw.events), charges: raw.charges.map(ownCharge) }
    const add = (map, key) => {
      let v = map.get(key)
      if (!v) map.set(key, (v = { intervals: [], charges: [], openSpans: [] }))
      return v
    }
    const openSpans = openSpansOf(raw.events)
    for (const i of h.intervals) add(h.byUser, i.userId).intervals.push(i)
    for (const c of h.charges) add(h.byUser, c.userId).charges.push(c)
    for (const sp of openSpans) add(h.byUser, sp.userId).openSpans.push(sp)
    for (const i of h.intervals) add(h.bySubscription, i.subscriptionId).intervals.push(i)
    for (const c of h.charges) add(h.bySubscription, c.subscriptionId).charges.push(c)
    for (const sp of openSpans) add(h.bySubscription, sp.subscriptionId).openSpans.push(sp)
    built.set(service, h)
    return h
  }
  const userById = new Map(rows.map((u) => [u.userId, u]))
  // Whole-base lists (reconciliation only): built the original way, on first use.
  let allIntervals = null
  let allCharges = null

  return {
    historyFrom,
    referenceDate,
    historyFromMs: zonedTimeToUtc(historyFrom).getTime(),
    endMs: dayBoundsUtc(referenceDate).end.getTime(),
    generatedAt,
    users: rows,
    userById,
    subscriptions: subs,
    get intervals() {
      return (allIntervals ??= accessIntervalsOf(events))
    },
    get charges() {
      return (allCharges ??= charges.filter((c) => LIFECYCLE_SERVICES.includes(c.service)).map(ownCharge))
    },
    historyOf: (userId, service) => (LIFECYCLE_SERVICES.includes(service) ? historiesOf(service).byUser.get(userId) : null) ?? EMPTY,
    subscriptionHistoryOf: (subscriptionId) => {
      const service = serviceOfSubscription.get(subscriptionId)
      return (service ? historiesOf(service).bySubscription.get(subscriptionId) : null) ?? EMPTY
    },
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
  const key = demoKeyOf(config)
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
