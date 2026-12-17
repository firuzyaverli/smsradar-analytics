/**
 * Calendar-date utilities (spec §9).
 * - Calendar dates are `YYYY-MM-DD` strings; arithmetic is done on UTC midnight, so it is DST-safe.
 * - The business time zone is the IANA zone `Asia/Baku`; the offset is never hard-coded,
 *   it is resolved through Intl for every instant.
 */

export const BUSINESS_TIME_ZONE = 'Asia/Baku'

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_MS = 86_400_000

export function isValidCalendarDate(value) {
  if (typeof value !== 'string') return false
  const m = DATE_RE.exec(value)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const t = new Date(Date.UTC(y, mo - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d
}

// Conversions are memoized per day: mock generation and filters call them hundreds of thousands
// of times over a handful of distinct days. Caches are bounded (cleared when they grow too large).
const CACHE_LIMIT = 100_000
const utcMsCache = new Map()
const dateCache = new Map()

function toUtcMs(date) {
  const cached = utcMsCache.get(date)
  if (cached !== undefined) return cached
  const m = DATE_RE.exec(date)
  if (!m) throw new RangeError(`Invalid calendar date: ${date}`)
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  if (utcMsCache.size > CACHE_LIMIT) utcMsCache.clear()
  utcMsCache.set(date, ms)
  return ms
}

function fromUtcMs(ms) {
  const day = Math.floor(ms / DAY_MS)
  let date = dateCache.get(day)
  if (date === undefined) {
    date = new Date(day * DAY_MS).toISOString().slice(0, 10)
    if (dateCache.size > CACHE_LIMIT) dateCache.clear()
    dateCache.set(day, date)
  }
  return date
}

export function addDays(date, days) {
  return fromUtcMs(toUtcMs(date) + days * DAY_MS)
}

/** Whole calendar days from `a` to `b` (b − a). */
export function diffDays(a, b) {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / DAY_MS)
}

export function maxDate(a, b) {
  return a >= b ? a : b
}

export function minDate(a, b) {
  return a <= b ? a : b
}

/** Inclusive list of days from `from` to `to`. Empty when from > to. */
export function eachDay(from, to) {
  const days = []
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d)
  return days
}

export function startOfMonth(date) {
  return `${date.slice(0, 7)}-01`
}

export function isWithin(date, from, to) {
  return date >= from && date <= to
}

const partsFormatterCache = new Map()

function partsFormatter(timeZone) {
  let f = partsFormatterCache.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    partsFormatterCache.set(timeZone, f)
  }
  return f
}

function zonedParts(instant, timeZone) {
  const out = {}
  for (const p of partsFormatter(timeZone).formatToParts(instant)) out[p.type] = p.value
  return out
}

/**
 * Offset (ms) of `timeZone` from UTC at `instant`, resolved through Intl (tz database).
 * Cached per 15-minute UTC bucket: modern tz offsets and transition instants are multiples
 * of 15 minutes, so the offset is constant inside a bucket — including DST zones.
 */
const BUCKET_MS = 15 * 60_000
const offsetCache = new Map()
// Per UTC day: the offset when it is the same at the day's start and the next day's start (no
// transition that day — almost every day), else null → the 15-minute buckets. Far fewer Intl calls.
const dayOffsetCache = new Map()

function offsetMs(instant, timeZone) {
  const day = Math.floor(instant / DAY_MS)
  let zoneDays = dayOffsetCache.get(timeZone)
  if (!zoneDays) dayOffsetCache.set(timeZone, (zoneDays = new Map()))
  let dayOffset = zoneDays.get(day)
  if (dayOffset === undefined) {
    const a = bucketOffsetMs(day * DAY_MS, timeZone)
    dayOffset = a === bucketOffsetMs((day + 1) * DAY_MS, timeZone) ? a : null
    if (zoneDays.size > 100_000) zoneDays.clear()
    zoneDays.set(day, dayOffset)
  }
  return dayOffset ?? bucketOffsetMs(instant, timeZone)
}

function bucketOffsetMs(instant, timeZone) {
  const bucket = Math.floor(instant / BUCKET_MS)
  let zone = offsetCache.get(timeZone)
  if (!zone) offsetCache.set(timeZone, (zone = new Map()))
  let offset = zone.get(bucket)
  if (offset === undefined) {
    const at = bucket * BUCKET_MS
    const p = zonedParts(new Date(at), timeZone)
    offset = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - at
    if (zone.size > 200_000) zone.clear()
    zone.set(bucket, offset)
  }
  return offset
}

/** Digits of `s` at [from, from + length) as a number; NaN when one is not a digit. */
function digitsAt(s, from, length) {
  let v = 0
  for (let i = from; i < from + length; i++) {
    const c = s.charCodeAt(i) - 48
    if (c < 0 || c > 9) return NaN
    v = v * 10 + c
  }
  return v
}

/**
 * 'YYYY-MM-DDTHH:mm:ss.sssZ' (toISOString — every instant of the base) read without the generic
 * Date parser: the base has hundreds of thousands of them. Anything else (or out of range) → null.
 */
function isoUtcMs(s) {
  if (s.length !== 24 || s[10] !== 'T' || s[23] !== 'Z' || s[4] !== '-' || s[7] !== '-' || s[13] !== ':' || s[16] !== ':' || s[19] !== '.') return null
  const y = digitsAt(s, 0, 4)
  const mo = digitsAt(s, 5, 2)
  const d = digitsAt(s, 8, 2)
  const h = digitsAt(s, 11, 2)
  const mi = digitsAt(s, 14, 2)
  const se = digitsAt(s, 17, 2)
  const ms = digitsAt(s, 20, 3)
  if (!(y >= 0 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && h <= 23 && mi <= 59 && se <= 59 && ms >= 0)) return null
  const out = Date.UTC(y, mo - 1, d, h, mi, se, ms)
  return d > 28 && new Date(out).getUTCDate() !== d ? null : out
}

function toMs(instant) {
  if (typeof instant === 'string') {
    const fast = isoUtcMs(instant)
    if (fast !== null) return fast
  }
  const ms = new Date(instant).getTime()
  if (Number.isNaN(ms)) throw new RangeError(`Invalid instant: ${String(instant)}`)
  return ms
}

/** Calendar date of an instant in the given time zone (default Asia/Baku). */
export function calendarDateOf(instant, timeZone = BUSINESS_TIME_ZONE) {
  const ms = toMs(instant)
  return fromUtcMs(ms + offsetMs(ms, timeZone))
}

/** "Today" in Asia/Baku for the given clock instant. */
export function todayIn(now, timeZone = BUSINESS_TIME_ZONE) {
  return calendarDateOf(now, timeZone)
}

/** UTC instant of local wall-clock time `date` + `secondsOfDay` in `timeZone`. */
export function zonedTimeToUtc(date, secondsOfDay = 0, timeZone = BUSINESS_TIME_ZONE) {
  const wall = toUtcMs(date) + secondsOfDay * 1000
  let guess = wall - offsetMs(wall, timeZone)
  // Re-resolve once in case the offset differs at the guessed instant (DST edges).
  guess = wall - offsetMs(guess, timeZone)
  return new Date(guess)
}

/** Half-open UTC bounds of a business day: [00:00, next day 00:00). */
export function dayBoundsUtc(date, timeZone = BUSINESS_TIME_ZONE) {
  return { start: zonedTimeToUtc(date, 0, timeZone), end: zonedTimeToUtc(addDays(date, 1), 0, timeZone) }
}

/** The wall-clock time of an instant in the time zone, as if it were UTC (whole seconds, ms) — Excel dates have no zone. */
export function wallClockMs(instant, timeZone = BUSINESS_TIME_ZONE) {
  const ms = toMs(instant)
  return Math.floor((ms + offsetMs(ms, timeZone)) / 1000) * 1000
}

/** `YYYY-MM-DD` → `DD.MM.YYYY`. */
export function formatDisplayDate(date) {
  const [y, m, d] = date.split('-')
  return `${d}.${m}.${y}`
}

/** ISO instant → `DD.MM.YYYY HH:mm:ss` in Asia/Baku. */
export function formatDisplayDateTime(instant, timeZone = BUSINESS_TIME_ZONE) {
  const p = zonedParts(new Date(instant), timeZone)
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}:${p.second}`
}

/**
 * The live app's moment label (user, 10.12.2026): data of today is as of the current minute, so
 * the page says when — `DD.MM.YYYY HH:mm` — when `generatedAt` falls on `date`; else null.
 */
export function liveMomentLabel(date, generatedAt, live) {
  if (!live || !generatedAt || calendarDateOf(new Date(generatedAt)) !== date) return null
  return formatDisplayDateTime(generatedAt).slice(0, 16)
}

/**
 * The as-of date for an export's Info sheet: today = the moment of the export (the data are live,
 * "günün sonu" would be a time still to come — bug 16); a past day = its end.
 */
export function asOfExportText(asOf, exportedAt) {
  return calendarDateOf(new Date(exportedAt)) === asOf
    ? `${formatDisplayDateTime(exportedAt).slice(0, 16)} (indiki an, Bakı vaxtı)`
    : `${formatDisplayDate(asOf)} (günün sonu, Bakı vaxtı)`
}

export function formatDisplayRange(from, to) {
  return from === to ? formatDisplayDate(from) : `${formatDisplayDate(from)} – ${formatDisplayDate(to)}`
}
