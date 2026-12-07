import { isActivation, isDeactivation } from '../mock/generator'

/**
 * Pure filtering/sorting helpers of the detail pages (spec §9, §12).
 * The future backend will do this server-side; the semantics here are the reference.
 */

const SEPARATORS = /[\s+\-()]/g

/**
 * Search over a masked phone (`+994 50 *** ** 12`) using ONLY the visible digits (spec §9:
 * "gizli rəqəmlər təxmin edilməsin"):
 * - 1–2 digits → operator prefix starts with them, or the last two digits end with them;
 * - longer input → must appear verbatim in the compact masked form (`99450*****12`);
 *   a leading 0 is read as the country code (`050` → `99450`). A full unmasked number
 *   therefore never matches — full-number search needs an authorised backend endpoint.
 */
export function matchesMaskedPhone(masked, query) {
  if (!query.trim()) return true
  const q = query.replace(SEPARATORS, '')
  if (!q) return false
  const parts = /^\+?(\d+)\s+(\d+)\s+[*\s]+?(\d+)$/.exec(masked.trim())
  if (/^\d{1,2}$/.test(q) && parts) {
    const prefix = parts[2] ?? ''
    const last = parts[3] ?? ''
    return prefix.startsWith(q) || last.endsWith(q)
  }
  const compact = masked.replace(SEPARATORS, '')
  const normalized = q.startsWith('0') ? `994${q.slice(1)}` : q
  return compact.includes(normalized)
}

/** True when the input looks like a full phone number (more digits than are ever visible). */
export function looksLikeFullPhone(query) {
  return (query.match(/\d/g)?.length ?? 0) >= 9 && !query.includes('*')
}

const normalizePlate = (s) => s.replace(/[\s\-.]/g, '').toUpperCase()

/** DQN search: case-, space- and dash-insensitive substring (`77rb` matches `77-RB-234`). */
export function matchesPlate(plate, query) {
  const q = normalizePlate(query)
  return !q || normalizePlate(plate).includes(q)
}

/** Structured ID filter: exact match (trimmed, case-insensitive for prefixed IDs like CHG-…). */
export function matchesId(id, filter) {
  if (!filter) return true
  return id.toUpperCase() === filter.trim().toUpperCase()
}

/** Free-text search over IDs: substring, case-insensitive. */
export function idContains(id, query) {
  return id.toUpperCase().includes(query.trim().toUpperCase())
}

/**
 * Event group membership (spec §6). Activation/deactivation check the status transition,
 * so a cancellation of an already inactive subscription is NOT a deactivation, and an
 * EXPIRED/DEACTIVATED event without an ACTIVE → non-ACTIVE transition is not counted.
 */
export function inEventGroup(e, group) {
  switch (group) {
    case 'all':
      return true
    case 'creation':
      return e.eventType === 'SUBSCRIPTION_CREATED'
    case 'activation':
      return isActivation(e)
    case 'deactivation':
      return isDeactivation(e)
  }
}

/** eventType AND eventGroup (spec §6). */
export function matchesEventFilters(
  e,
  eventType,
  eventGroup,
) {
  return (!eventType || e.eventType === eventType) && (!eventGroup || inEventGroup(e, eventGroup))
}

/**
 * Stable sort by one column with a tiebreak (default column DESC, then the row ID DESC).
 * Numeric IDs compare numerically so "40010" > "4009".
 */
export function sortRows(
  rows,
  get,
  order,
  tiebreak,
) {
  const dir = order === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => dir * compareValues(get(a), get(b)) || -compareValues(tiebreak(a), tiebreak(b)))
}

function compareValues(a, b) {
  if (/^\d+$/.test(a) && /^\d+$/.test(b) && a.length !== b.length) return a.length - b.length
  return a < b ? -1 : a > b ? 1 : 0
}
