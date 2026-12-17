/**
 * Unified duration registry (spec v2.2 PART 1 §8). Statistical segmentation only:
 * 1 day = 24 h, 1 month = 30 days, 1 year = 365 days. Bucket = [min, max): min included,
 * max excluded. Every chart, tooltip and filter uses these definitions.
 */

const HOUR_MS = 3_600_000
export const DAY_MS = 24 * HOUR_MS

export const UNKNOWN_DURATION = 'UNKNOWN'

/**
 * Timestamp precision → error of one timestamp (ms): a MINUTE/DAY timestamp is truncated, the
 * true instant lies in [t, t + error). SECOND is treated as exact. UNKNOWN → no exact duration.
 */
const PRECISION_ERROR_MS = {
  SECOND: 0,
  MINUTE: 60_000,
  DAY: DAY_MS,
  UNKNOWN: null,
}

/** Worst of several precisions (UNKNOWN > DAY > MINUTE > SECOND). */
const PRECISION_RANK = { SECOND: 0, MINUTE: 1, DAY: 2, UNKNOWN: 3 }
export function worstPrecision(...precisions) {
  let worst = 'SECOND'
  for (const p of precisions) if ((PRECISION_RANK[p ?? 'UNKNOWN'] ?? 3) > PRECISION_RANK[worst]) worst = p ?? 'UNKNOWN'
  return worst
}

const bucket = (id, label, minDays, maxDays) => ({ id, label, minDays, maxDays })

/** Chart 1 — active users' tenure (days). */
export const TENURE_BUCKETS = [
  bucket('D0_30', '0–30 gün', 0, 30),
  bucket('D30_90', '1–3 ay', 30, 90),
  bucket('D90_180', '3–6 ay', 90, 180),
  bucket('D180_365', '6–12 ay', 180, 365),
  bucket('D365_730', '1–2 il', 365, 730),
  bucket('D730_1095', '2–3 il', 730, 1095),
  bucket('D1095_PLUS', '3+ il', 1095, null),
]

/** Month-end active users by time since registration — how long they have been in the base (user, 09.12.2026). */
export const REGISTRATION_TENURE_BUCKETS = [
  bucket('D0_30', '1 aydan az', 0, 30),
  bucket('D30_90', '1–3 ay', 30, 90),
  bucket('D90_180', '3–6 ay', 90, 180),
  bucket('D180_365', '6–12 ay', 180, 365),
  bucket('D365_PLUS', '1 il və daha çox', 365, null),
]

/** Chart 4 — completed activity duration (days). */
export const COMPLETED_DURATION_BUCKETS = [
  bucket('D0_1', '1 gündən az', 0, 1),
  bucket('D1_7', '1–7 gün', 1, 7),
  bucket('D7_30', '7–30 gün', 7, 30),
  bucket('D30_90', '1–3 ay', 30, 90),
  bucket('D90_180', '3–6 ay', 90, 180),
  bucket('D180_365', '6–12 ay', 180, 365),
  bucket('D365_730', '1–2 il', 365, 730),
  bucket('D730_PLUS', '2+ il', 730, null),
]

/** Chart 5 — time since the service stopped (days). */
export const RECENCY_BUCKETS = [
  bucket('D0_7', '0–7 gün', 0, 7),
  bucket('D7_30', '7–30 gün', 7, 30),
  bucket('D30_90', '1–3 ay', 30, 90),
  bucket('D90_180', '3–6 ay', 90, 180),
  bucket('D180_365', '6–12 ay', 180, 365),
  bucket('D365_730', '1–2 il', 365, 730),
  bucket('D730_PLUS', '2+ il', 730, null),
]

/**
 * Cumulative indicators under Chart 1 — always by time since the FIRST activation.
 * Overlapping by design (never summed with each other).
 */
const CUMULATIVE_INDICATORS = [
  { id: 'LAST_1M', label: 'Son 1 ay', maxDays: 30 },
  { id: 'LAST_3M', label: 'Son 3 ay', maxDays: 90 },
  { id: 'LAST_6M', label: 'Son 6 ay', maxDays: 180 },
  { id: 'LAST_12M', label: 'Son 12 ay', maxDays: 365 },
  { id: 'OLDER_1Y', label: '1 il və daha əvvəl', minDays: 365 },
  { id: 'UNKNOWN', label: 'İlk aktivləşməsi naməlum' },
]

/**
 * Is the true duration certainly inside [minDays, maxDays)? With error e the true value lies in
 * the open range (d − e, d + e); with e = 0 it is exactly d.
 */
function certainlyWithin(durationMs, errorMs, minDays, maxDays) {
  const lo = (durationMs - errorMs) / DAY_MS
  const hi = (durationMs + errorMs) / DAY_MS
  // A duration is never negative, so a lower edge of 0 always holds.
  const aboveMin = minDays === undefined || minDays === null || minDays === 0 || lo >= minDays
  const belowMax = maxDays === undefined || maxDays === null || (errorMs === 0 ? hi < maxDays : hi <= maxDays)
  return aboveMin && belowMax
}

/**
 * Bucket of a duration. `errorMs` is the total uncertainty (both ends): the duration is
 * classified only when its whole uncertainty range lands in one bucket, otherwise UNKNOWN.
 * null duration or unknown precision → UNKNOWN. A duration is never invented.
 */
export function durationBucket(durationMs, errorMs, buckets) {
  if (durationMs === null || durationMs === undefined || errorMs === null || errorMs === undefined || durationMs < 0) return UNKNOWN_DURATION
  const b = buckets.find((x) => certainlyWithin(durationMs, errorMs, x.minDays, x.maxDays))
  return b ? b.id : UNKNOWN_DURATION
}

/** Uncertainty of a duration between two timestamps of the given precisions. */
export function durationErrorMs(...precisions) {
  let total = 0
  for (const p of precisions) {
    const e = PRECISION_ERROR_MS[p ?? 'UNKNOWN']
    if (e === null || e === undefined) return null
    total += e
  }
  return total
}

/** Cumulative indicator membership by time since the first activation (null → UNKNOWN only). */
export function cumulativeIndicatorsOf(durationMs, errorMs) {
  if (durationMs === null || durationMs === undefined || errorMs === null || errorMs === undefined) return ['UNKNOWN']
  const out = []
  for (const c of CUMULATIVE_INDICATORS) {
    if (c.id === 'UNKNOWN') continue
    if (certainlyWithin(durationMs, errorMs, c.minDays, c.maxDays)) out.push(c.id)
  }
  // Straddling 365 days: neither "last 12 months" nor "older" can be confirmed.
  if (!out.includes('LAST_12M') && !out.includes('OLDER_1Y')) return ['UNKNOWN']
  return out
}
