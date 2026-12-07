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
