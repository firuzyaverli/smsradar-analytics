import { dayBoundsUtc } from '../../utils/dates'
import { worstPrecision } from './durations'

/**
 * Activity-period reconstruction (spec v2.2 PART 1 §3, §6–§7). Pure functions over access
 * intervals { subscriptionId, startMs, endMs|null, accessType, endReason, endReasonConfirmed,
 * precision }. Interval semantics: [startedAt, endedAt).
 */

export const FREE_ACCESS_TYPES = ['FREE_TRIAL', 'PROMO', 'GIFT', 'ADMIN_GRANTED']

/** As-of cutoff: the next day's 00:00 in Asia/Baku, exclusive. */
export function asOfCutoffMs(asOf) {
  return dayBoundsUtc(asOf).end.getTime()
}

/**
 * Intervals as seen at the cutoff: anything starting at/after it is a future event and is
 * dropped; an interval still running at the cutoff is open (endMs null, no end reason yet).
 */
export function clipAtCutoff(intervals, cutoffMs) {
  const out = []
  for (const i of intervals) {
    if (i.startMs >= cutoffMs) continue
    const open = i.endMs === null || i.endMs > cutoffMs
    out.push(open ? { ...i, endMs: null, endReason: null } : i)
  }
  return out
}

/**
 * Merges overlapping and gap-less (touching) intervals of one user + service into activity
 * periods. Charges, renewals and a subscription ID change without a gap never start a new
 * period; any real pause (even minutes) does. End reason = the reason of the interval that
 * ends last; at the same instant a single confirmed (service-level) reason wins, otherwise
 * conflicting reasons → UNKNOWN.
 */
export function reconstructPeriods(clipped, { userId = '', service = '' } = {}) {
  const sorted = [...clipped].sort((a, b) => a.startMs - b.startMs || (a.endMs ?? Infinity) - (b.endMs ?? Infinity))
  const periods = []
  let cur = null
  for (const i of sorted) {
    if (cur && (cur.endMs === null || i.startMs <= cur.endMs)) {
      cur.subscriptionIds.add(i.subscriptionId)
      cur.accessTypes.add(i.accessType)
      cur.intervals.push(i)
      if (cur.endMs === null) continue
      if (i.endMs === null) {
        cur.endMs = null
        cur.endReason = null
        cur.endPrecision = i.precision
        cur.enders = []
      } else if (i.endMs > cur.endMs) {
        cur.endMs = i.endMs
        cur.endPrecision = i.precision
        cur.enders = [i]
      } else if (i.endMs === cur.endMs) {
        cur.enders.push(i)
      }
      continue
    }
    cur = {
      startMs: i.startMs,
      endMs: i.endMs,
      startPrecision: i.precision,
      endPrecision: i.precision,
      subscriptionIds: new Set([i.subscriptionId]),
      accessTypes: new Set([i.accessType]),
      intervals: [i],
      enders: i.endMs === null ? [] : [i],
    }
    periods.push(cur)
  }
  return periods.map((p, n) => ({
    periodId: `${userId}:${service}:${n + 1}`,
    userId,
    service,
    subscriptionIds: [...p.subscriptionIds],
    startMs: p.startMs,
    endMs: p.endMs,
    accessTypes: [...p.accessTypes],
    endReason: p.endMs === null ? null : endReasonOf(p.enders),
    startPrecision: p.startPrecision,
    endPrecision: p.endPrecision,
    timestampPrecision: worstPrecision(p.startPrecision, ...(p.endMs === null ? [] : [p.endPrecision])),
    intervals: p.intervals,
  }))
}

function endReasonOf(enders) {
  const reasons = new Set(enders.map((i) => i.endReason ?? 'UNKNOWN'))
  if (reasons.size === 1) return [...reasons][0]
  const confirmed = new Set(enders.filter((i) => i.endReasonConfirmed).map((i) => i.endReason ?? 'UNKNOWN'))
  return confirmed.size === 1 ? [...confirmed][0] : 'UNKNOWN'
}

/**
 * History coverage at the cutoff. COMPLETE = valid, gap-less history from the first date the
 * user could use the service (registration) up to the cutoff; PARTIAL = known gaps / missing
 * start or end; UNKNOWN = coverage not confirmed.
 */
export function evaluateCoverage(cov, registeredAtMs, cutoffMs) {
  if (!cov || cov.completeness === 'UNKNOWN' || cov.coverageFromMs === null) {
    return { completeness: 'UNKNOWN', fromMs: null, throughMs: null, gaps: [], startsAtRegistration: false }
  }
  const gaps = cov.missingIntervals.filter((g) => g.fromMs < cutoffMs)
  const throughMs = cov.coverageThroughMs
  const reachesCutoff = throughMs === null || throughMs >= cutoffMs
  const startsAtRegistration = cov.coverageFromMs <= registeredAtMs
  const complete = startsAtRegistration && gaps.length === 0 && reachesCutoff
  return { completeness: complete ? 'COMPLETE' : 'PARTIAL', fromMs: cov.coverageFromMs, throughMs, gaps, startsAtRegistration }
}

/** Is the instant outside the known history (before the coverage, inside a gap, after its end)? */
export function isUnknownInstant(coverage, ms) {
  if (coverage.completeness === 'UNKNOWN') return true
  if (ms < coverage.fromMs) return true
  if (coverage.throughMs !== null && ms >= coverage.throughMs) return true
  return coverage.gaps.some((g) => ms >= g.fromMs && ms < g.toMs)
}

/**
 * Was the period's start observed? A period starting right where the known history starts
 * (the coverage start when it is after registration, or the end of a gap) may have begun earlier.
 */
export function isStartKnown(coverage, p) {
  if (coverage.completeness === 'UNKNOWN') return false
  if (!coverage.startsAtRegistration && p.startMs <= coverage.fromMs) return false
  return !coverage.gaps.some((g) => g.fromMs < p.startMs && p.startMs <= g.toMs)
}

/** Was the period's end observed (not cut by a gap or by the end of the coverage)? */
export function isEndKnown(coverage, p) {
  if (p.endMs === null || coverage.completeness === 'UNKNOWN') return false
  if (coverage.throughMs !== null && p.endMs >= coverage.throughMs) return false
  return !coverage.gaps.some((g) => g.fromMs <= p.endMs && p.endMs < g.toMs)
}

/** No missing history inside the period (it could have paused / restarted unseen). */
export function hasNoGapInside(coverage, p, cutoffMs) {
  const end = p.endMs ?? cutoffMs
  return !coverage.gaps.some((g) => g.fromMs < end && g.toMs > p.startMs)
}

/** The period's start, end and inside are all observed → its duration is exact. */
export function isPeriodExact(coverage, p, cutoffMs) {
  return isStartKnown(coverage, p) && (p.endMs === null || isEndKnown(coverage, p)) && hasNoGapInside(coverage, p, cutoffMs)
}
