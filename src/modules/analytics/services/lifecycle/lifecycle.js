import { durationErrorMs } from './durations'
import {
  asOfCutoffMs,
  clipAtCutoff,
  evaluateCoverage,
  FREE_ACCESS_TYPES,
  hasNoGapInside,
  isEndKnown,
  isPeriodExact,
  isStartKnown,
  isUnknownInstant,
  reconstructPeriods,
} from './periods'

/**
 * UserSubscriptionLifecycle rows (spec v2.2 PART 1 §9) for one service at an as-of date.
 * The analytic unit is userId + service. Access status comes from the access history only —
 * charges are reported separately (billingStatus) and never decide activity.
 * null = unknown value, 0 = a real zero; nothing is guessed from an incomplete history.
 */

const iso = (ms) => (ms === null || ms === undefined ? null : new Date(ms).toISOString())

/** Lifecycle of one user + service. `history` = { intervals, charges } of that user + service. */
export function computeLifecycle({ user, service, history, coverageRaw, asOf, cutoffMs = asOfCutoffMs(asOf), subscribed = false }) {
  const coverage = evaluateCoverage(coverageRaw, user.registeredAtMs, cutoffMs)
  const clipped = clipAtCutoff(history.intervals, cutoffMs)
  const periods = reconstructPeriods(clipped, { userId: user.userId, service })
  const complete = coverage.completeness === 'COMPLETE'
  const last = periods.at(-1) ?? null
  const openPeriod = last && last.endMs === null ? last : null

  // Access status at the cutoff: observed access wins; otherwise an unknown instant stays unknown.
  let accessStatus
  if (openPeriod) accessStatus = 'ACTIVE'
  else if (isUnknownInstant(coverage, cutoffMs - 1)) accessStatus = 'UNKNOWN'
  else accessStatus = 'INACTIVE'

  const completed = periods.filter((p) => p.endMs !== null)
  const lastCompleted = completed.at(-1) ?? null
  const first = periods[0] ?? null

  const firstKnown = complete && first !== null
  const currentExact = openPeriod !== null && isStartKnown(coverage, openPeriod) && hasNoGapInside(coverage, openPeriod, cutoffMs)
  const lastCompletedExact = lastCompleted !== null && isPeriodExact(coverage, lastCompleted, cutoffMs)
  const lastEndKnown = lastCompleted !== null && isEndKnown(coverage, lastCompleted)
  // Time since the stop needs the whole stretch from that end to the cutoff to be observed.
  const stopObserved =
    lastCompleted !== null && accessStatus === 'INACTIVE' && lastEndKnown && !coverage.gaps.some((g) => g.toMs > lastCompleted.endMs)

  const durationOf = (p) => (p.endMs ?? cutoffMs) - p.startMs
  const activeAccessTypes = [...new Set(clipped.filter((i) => i.endMs === null).map((i) => i.accessType))]
  const allAccessTypes = new Set(clipped.map((i) => i.accessType))
  const charges = history.charges.filter((c) => c.chargedAtMs < cutoffMs)
  const successful = charges.filter((c) => c.status === 'SUCCESS')
  const lastCharge = charges.reduce((a, c) => (!a || c.chargedAtMs > a.chargedAtMs ? c : a), null)

  return {
    rowId: user.userId,
    userId: user.userId,
    service,
    phone: user.phone,
    maskedPhone: user.maskedPhone,
    registeredAt: user.registeredAt,
    registeredAtMs: user.registeredAtMs,
    // Internal (not listed / exported): the as-of cutoff — the current month's durations end here —
    // and the spans the subscription was on (Aktiv / Balans yoxdur / Gözləmədə) before it.
    cutoffMs,
    openSpans: (history.openSpans ?? []).filter((s) => s.startMs < cutoffMs).map((s) => ({ startMs: s.startMs, endMs: s.endMs !== null && s.endMs < cutoffMs ? s.endMs : null })),
    accessStatus,
    lifecycleSegment: segmentOf(accessStatus, periods.length, complete, subscribed),
    billingStatus: billingStatusOf(lastCharge, activeAccessTypes),
    subscriptionIds: [...new Set(clipped.map((i) => i.subscriptionId))],
    firstActivatedAt: firstKnown ? iso(first.startMs) : null,
    lastActivatedAt: last && isStartKnown(coverage, last) ? iso(last.startMs) : null,
    lastDeactivatedAt: lastEndKnown ? iso(lastCompleted.endMs) : null,
    subscriptionPeriodCount: complete ? periods.length : null,
    observedPeriodCount: periods.length,
    completedPeriodCount: complete ? completed.length : null,
    // Durations (ms) + their uncertainty from the timestamps' precision.
    timeSinceFirstActivationMs: firstKnown ? cutoffMs - first.startMs : null,
    timeSinceFirstActivationErrorMs: firstKnown ? durationErrorMs(first.startPrecision) : null,
    currentActiveDurationMs: currentExact ? cutoffMs - openPeriod.startMs : null,
    currentActiveDurationErrorMs: currentExact ? durationErrorMs(openPeriod.startPrecision) : null,
    totalActiveDurationMs: complete ? periods.reduce((n, p) => n + durationOf(p), 0) : null,
    totalActiveDurationErrorMs: complete ? durationErrorMs(...periods.flatMap((p) => (p.endMs === null ? [p.startPrecision] : [p.startPrecision, p.endPrecision]))) : null,
    firstPeriodDurationMs: complete && first && first.endMs !== null ? durationOf(first) : null,
    firstPeriodDurationErrorMs: complete && first && first.endMs !== null ? durationErrorMs(first.startPrecision, first.endPrecision) : null,
    lastCompletedPeriodDurationMs: lastCompletedExact ? durationOf(lastCompleted) : null,
    lastCompletedPeriodDurationErrorMs: lastCompletedExact ? durationErrorMs(lastCompleted.startPrecision, lastCompleted.endPrecision) : null,
    timeSinceStopMs: stopObserved ? cutoffMs - lastCompleted.endMs : null,
    timeSinceStopErrorMs: stopObserved ? durationErrorMs(lastCompleted.endPrecision) : null,
    successfulChargeCount: successful.length,
    lastChargeAt: lastCharge ? iso(lastCharge.chargedAtMs) : null,
    activeAccessTypes,
    hasEverPaid: allAccessTypes.has('PAID'),
    hasActivePaidAccess: activeAccessTypes.includes('PAID'),
    hasActiveFreeAccess: activeAccessTypes.some((t) => FREE_ACCESS_TYPES.includes(t)),
    // A confirmed re-activation: an earlier period's end was observed and another period followed
    // (two pieces split only by missing history may be one continuous period).
    hasConfirmedReactivation: periods.slice(0, -1).some((p) => isEndKnown(coverage, p)),
    // The reason of the last stop, also for someone active again ("Son dayanma" has a date — bug 6).
    lastDeactivationReason: lastCompleted ? (lastCompleted.endReason ?? 'UNKNOWN') : null,
    historyCoverage: {
      completeness: coverage.completeness,
      coverageFrom: iso(coverage.fromMs),
      coverageThrough: iso(coverage.throughMs),
      missingIntervals: coverage.gaps.map((g) => ({ from: iso(g.fromMs), to: iso(g.toMs) })),
      timestampPrecision: coverageRaw?.timestampPrecision ?? 'UNKNOWN',
    },
    periods,
  }
}

/**
 * LifecycleSegment priority (PART 2 §4): confirmed active → ACTIVE; not active with confirmed
 * past activity → FORMER; not active and never active in a COMPLETE history → NEVER_PAID when the
 * row had subscribed (subscribed, the money never taken — Balans yoxdur / Gözləmədə, or deleted
 * before paying; every subscription row), else NEVER_SUBSCRIBED (never subscribed at all);
 * anything else → UNKNOWN.
 */
export function segmentOf(accessStatus, observedPeriods, complete, subscribed = false) {
  if (accessStatus === 'ACTIVE') return 'ACTIVE'
  if (accessStatus === 'INACTIVE' && observedPeriods > 0) return 'FORMER'
  if (accessStatus === 'INACTIVE' && complete) return subscribed ? 'NEVER_PAID' : 'NEVER_SUBSCRIBED'
  return 'UNKNOWN'
}

function billingStatusOf(lastCharge, activeAccessTypes) {
  if (lastCharge) {
    if (lastCharge.status === 'SUCCESS') return 'PAID'
    if (lastCharge.status === 'FAILED') return 'PAYMENT_FAILED'
    if (lastCharge.status === 'PENDING') return 'PENDING'
    return 'UNKNOWN'
  }
  if (activeAccessTypes.length > 0 && activeAccessTypes.every((t) => FREE_ACCESS_TYPES.includes(t))) return 'NOT_REQUIRED'
  return 'UNKNOWN'
}

/**
 * Lifecycle rows of one service at the as-of date: every user registered by the cutoff
 * (Premium / İmtahan), or every subscription created by the cutoff (Avtomobil / Vəsiqələr — a
 * row per car / license subscription: its "registration" is its creation, its periods are its
 * own Aktiv spans; rowId = subscriptionId).
 */
export function computeLifecycles(ds, service, asOf, unit = 'USER', cutoffMs = asOfCutoffMs(asOf)) {
  const rows = []
  if (unit === 'SUBSCRIPTION') {
    for (const sub of ds.subscriptions) {
      if (sub.service !== service || sub.createdAtMs >= cutoffMs) continue
      const owner = ds.userById.get(sub.userId)
      const entity = { userId: sub.userId, phone: owner?.phone ?? '', maskedPhone: owner?.maskedPhone ?? '', registeredAt: sub.createdAt, registeredAtMs: sub.createdAtMs }
      const coverageRaw = { completeness: 'COMPLETE', coverageFromMs: sub.createdAtMs, coverageThroughMs: null, missingIntervals: [], timestampPrecision: 'SECOND' }
      // every subscription row is subscribed: one never Aktiv is "joined, never charged" (Balans yoxdur), not "never subscribed"
      const row = computeLifecycle({ user: entity, service, history: ds.subscriptionHistoryOf(sub.subscriptionId), coverageRaw, asOf, cutoffMs, subscribed: true })
      row.rowId = sub.subscriptionId
      row.subscriptionId = sub.subscriptionId
      row.subscriptionDisplay = sub.display
      rows.push(row)
    }
    return rows
  }
  // Users who created a subscription of the service by the cutoff (deleted ones too): the status
  // tree's "Qoşulanlar" (user, 09.12.2026); the rest never subscribed.
  const subscribedUsers = new Set(ds.subscriptions.filter((s) => s.service === service && s.createdAtMs < cutoffMs).map((s) => s.userId))
  for (const user of ds.users) {
    if (user.registeredAtMs >= cutoffMs) continue
    const history = ds.historyOf(user.userId, service)
    rows.push(computeLifecycle({ user, service, history, coverageRaw: ds.coverageOf(user.userId, service), asOf, cutoffMs, subscribed: subscribedUsers.has(user.userId) }))
  }
  return rows
}

/** Asia/Baku calendar day of an ISO instant (helper for reconciliation and display). */
