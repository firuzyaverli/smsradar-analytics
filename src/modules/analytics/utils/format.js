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
 * "12,3%" — one decimal, az-AZ comma; "—" when the base is 0. Manual like formatNumber: Chrome has
 * no `az` ICU numbers, so toLocaleString('az-AZ') would print "12.3%".
 */
export function formatShare(count, total) {
  if (!total) return MESSAGES.noValue
  return `${((count / total) * 100).toFixed(1).replace('.', ',')}%`
}

/**
 * Shares of parts that make up a whole, each "12,3%", summing to exactly 100,0% (largest remainder:
 * tenths of a percent are rounded down, the lost tenths go to the parts with the largest remainders).
 * All parts 0 → every share "—".
 */
export function formatSharesOfWhole(counts) {
  const total = counts.reduce((a, b) => a + b, 0)
  if (!total) return counts.map(() => MESSAGES.noValue)
  const exact = counts.map((n) => (n / total) * 1000)
  const tenths = exact.map(Math.floor)
  let left = 1000 - tenths.reduce((a, b) => a + b, 0)
  const order = exact.map((x, i) => [x - tenths[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (const [, i] of order) {
    if (left <= 0) break
    tenths[i] += 1
    left -= 1
  }
  return tenths.map((t) => `${Math.floor(t / 10)},${t % 10}%`)
}
