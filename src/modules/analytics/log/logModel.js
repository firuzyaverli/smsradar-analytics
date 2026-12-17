import { isOneOf, LOG_CATEGORIES, LOG_COLUMNS } from '../registry/enums'
import { LOG_CATEGORY_LABELS } from '../registry/labels'
import { diffDays, eachDay } from '../utils/dates'

/**
 * Log sheet (pure) — the user's daily Excel: fixed "Kateqoriyalar" rows, and per day two
 * columns, Aktiv | Hamısı. A Set writes the filtered count of a panel into one cell
 * (category × "to" date × column).
 */

/**
 * Rows that are a single field (no Aktiv / deaktiv split): a Set only ever writes their
 * Hamısı cell, and their Aktiv cell stays closed (an old value there is ignored).
 */
export const ALL_ONLY_CATEGORIES = ['CARD_CUSTOMERS', 'CHANCE', 'AUTO_REPORT_AZN3', 'AUTO_REPORT_AZN6']

/**
 * "Premium + İmtahan aktiv" counts only users active in both — its value is an Aktiv value, so it
 * fills the Aktiv column and its Hamısı cell is closed (user, 13.12.2026: the name and the closed
 * Aktiv cell contradicted each other). An older Set in its Hamısı cell is read as Aktiv.
 */
export const ACTIVE_ONLY_CATEGORIES = ['PREMIUM_EXAM_ACTIVE']

export const hasActiveColumn = (category) => !ALL_ONLY_CATEGORIES.includes(category)
export const hasAllColumn = (category) => !ACTIVE_ONLY_CATEGORIES.includes(category)
/** Is this Log cell open (a Set can write it)? */
export const hasLogColumn = (category, column) => (column === 'ACTIVE' ? hasActiveColumn(category) : hasAllColumn(category))

/** Longer spans only show the days that have a Set (no hundreds of empty columns). */
export const CONTINUOUS_DAYS_MAX = 62

/**
 * Every category is always a row (the template is ready before anything is Set). Days run
 * from the first to the last day with a value; an empty log shows `emptyDate` today.
 */
export function buildLogMatrix(stored, emptyDate) {
  // Cells of categories that are no longer rows are ignored.
  const cells = stored
    .map((c) => (ACTIVE_ONLY_CATEGORIES.includes(c.category) && c.column === 'ALL' ? { ...c, column: 'ACTIVE' } : c))
    .filter((c) => isOneOf(LOG_CATEGORIES, c.category) && hasLogColumn(c.category, c.column))
  const used = [...new Set(cells.map((c) => c.date))].sort()
  const first = used[0]
  const last = used.at(-1)
  const dates = !first || !last ? [emptyDate] : diffDays(first, last) < CONTINUOUS_DAYS_MAX ? eachDay(first, last) : used
  const index = new Map(cells.map((c) => [`${c.category}|${c.date}|${c.column}`, c]))
  const cellAt = (category, d, col) => index.get(`${category}|${d}|${col}`) ?? null
  const rows = LOG_CATEGORIES.map((category) => ({
    category,
    label: LOG_CATEGORY_LABELS[category],
    days: dates.map((d) => Object.fromEntries(LOG_COLUMNS.map((col) => [col, cellAt(category, d, col)]))),
  }))
  return { dates, rows, filled: cells.length }
}

export function logCell(ctx) {
  return {
    datasetId: ctx.dataset,
    category: ctx.target.category,
    column: ctx.target.column,
    date: ctx.date,
    value: ctx.value,
    filters: ctx.filters,
    savedAt: ctx.savedAt.toISOString(),
  }
}
