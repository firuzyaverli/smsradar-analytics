import { MESSAGES } from '../registry/labels'

/** Thousands separator: non-breaking space, so a number never wraps mid-value. */
export const THOUSANDS_SEPARATOR = '\u00A0'

/**
 * Space-grouped integer ("107 916"; product decision 03.12.2026 — "." would read like a date next
 * to 30.11.2026). null/undefined → "—", real 0 → "0".
 * Grouping is manual: Intl output depends on the browser's ICU data (Chrome has no `az` numbers).
 */
export function formatNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return MESSAGES.noValue
  const rounded = Math.round(value)
  const digits = String(Math.abs(rounded)).replace(/\B(?=(\d{3})+(?!\d))/g, THOUSANDS_SEPARATOR)
  return rounded < 0 ? `−${digits}` : digits
}

/** Signed change: "+12", "−5", "0". */
export function formatSigned(value) {
  return value > 0 ? `+${formatNumber(value)}` : formatNumber(value)
}

/**
 * "12,3%" — one decimal, az-AZ comma; "—" when the base is 0. Every share is its own value rounded
 * half up (4,05 → 4,1): never adjusted so that the parts add up to exactly 100,0% (user, 21.12.2026).
 * Counted in whole tenths: a float (4.05 = 4.0499…) would round down. Manual like formatNumber:
 * Chrome has no `az` ICU numbers, so toLocaleString('az-AZ') would print "12.3%".
 */
export function formatShare(count, total) {
  if (!total) return MESSAGES.noValue
  const tenths = Math.floor((2 * count * 1000 + total) / (2 * total))
  return `${Math.floor(tenths / 10)},${tenths % 10}%`
}
