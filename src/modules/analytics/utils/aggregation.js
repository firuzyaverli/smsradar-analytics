import { eachDay } from './dates'

/**
 * Aggregation rules (spec §5):
 * - SNAPSHOT: value of the last day of the interval; never summed; no fallback to an earlier day.
 * - FLOW: sum of daily values; if any day is null the sum is NOT presented as a full result.
 * - UNIQUE_FLOW: distinct IDs over the whole interval; daily unique counts are never summed.
 *
 * `null` = not available; `0` = a real value.
 */

/** Builds a dense day → value map over [from, to]; days without an entry become null. */
export function densify(values, from, to) {
  const byDate = new Map()
  for (const v of values) byDate.set(v.date, v.value)
  return eachDay(from, to).map((date) => ({ date, value: byDate.get(date) ?? null }))
}

export function hasValue(v) {
  return typeof v === 'number' && Number.isFinite(v)
}

/** Availability of a daily series: all null → UNAVAILABLE; some null → PARTIAL; else SUCCESS/EMPTY. */
export function seriesAvailability(series) {
  const known = series.filter((d) => hasValue(d.value))
  if (known.length === 0) return 'UNAVAILABLE'
  if (known.length < series.length) return 'PARTIAL'
  return known.every((d) => d.value === 0) ? 'EMPTY' : 'SUCCESS'
}

export function aggregateSnapshot(values, from, to) {
  const series = densify(values, from, to)
  const missingDays = series.filter((d) => !hasValue(d.value)).map((d) => d.date)
  const last = series.at(-1)?.value ?? null
  if (!hasValue(last)) {
    return {
      value: null,
      availability: 'UNAVAILABLE',
      missingDays,
      reason: missingDays.length === series.length ? 'NO_DATA' : 'LAST_DAY_MISSING',
    }
  }
  return { value: last, availability: last === 0 ? 'EMPTY' : 'SUCCESS', missingDays }
}

export function aggregateFlow(values, from, to) {
  const series = densify(values, from, to)
  const availability = seriesAvailability(series)
  const missingDays = series.filter((d) => !hasValue(d.value)).map((d) => d.date)
  const knownSum = series.reduce((sum, d) => sum + (hasValue(d.value) ? d.value : 0), 0)
  if (availability === 'UNAVAILABLE') return { value: null, availability, missingDays, reason: 'NO_DATA' }
  if (availability === 'PARTIAL') return { value: null, availability, partialValue: knownSum, missingDays }
  return { value: knownSum, availability, missingDays }
}

/**
 * UNIQUE_FLOW over an interval from per-event IDs (detail data).
 * `ids` must contain the IDs of every event in the interval.
 */
export function aggregateUniqueFromIds(ids) {
  const value = new Set(ids).size
  return { value, availability: value === 0 ? 'EMPTY' : 'SUCCESS', missingDays: [] }
}

/**
 * UNIQUE_FLOW when only daily unique aggregates exist (e.g. Excel):
 * a single day can be shown as-is; a multi-day interval cannot be derived by summing.
 */
export function aggregateUniqueFromDailyOnly(
  values,
  from,
  to,
) {
  const series = densify(values, from, to)
  if (series.length === 1) {
    const v = series[0]?.value ?? null
    if (!hasValue(v)) return { value: null, availability: 'UNAVAILABLE', missingDays: [from], reason: 'NO_DATA' }
    return { value: v, availability: v === 0 ? 'EMPTY' : 'SUCCESS', missingDays: [] }
  }
  return {
    value: null,
    availability: 'UNAVAILABLE',
    missingDays: series.filter((d) => !hasValue(d.value)).map((d) => d.date),
    reason: 'DETAIL_REQUIRED',
  }
}

/** Data exists = the value is a number (0 included). */
export function isDataPresent(availability) {
  return availability === 'SUCCESS' || availability === 'EMPTY' || availability === 'PARTIAL'
}
