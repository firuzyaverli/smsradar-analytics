import { addDays, maxDate, startOfMonth, todayIn } from './dates'

/** Date presets (spec §9, v1.4 §1–2). */

export const STANDARD_PRESETS = ['today', 'yesterday', 'last7', 'currentMonth']

export const PRESET_LABELS = {
  today: 'Bu gün',
  yesterday: 'Dünən',
  last7: 'Son 7 gün',
  currentMonth: 'Cari ay',
  datasetLast7: 'Dataset üzrə son 7 gün',
  // Not selectable: shown when the from/to fields hold a range no preset produces.
  custom: 'Xüsusi interval',
}

/**
 * First day of the DEMO dataset (mock interval start). 01.01.2026 (was 01.06.2026, user decision
 * 08.12.2026): the Ümumi panel's monthly charts cover the last 12 months, each with its own data.
 */
export const DEMO_START_DATE = '2026-01-01'

/**
 * DEMO reference date = the DEMO dataset's last day: today (Asia/Baku) when the app loads, so the
 * demo always runs up to today (user decision 07.12.2026; it used to be fixed at 03.12.2026, spec §7).
 * For a given day the dataset stays deterministic. Tests pin the clock to 03.12.2026 (src/test/setup.js).
 */
export const DEMO_REFERENCE_DATE = todayIn(new Date())

/**
 * The "to" date field is EXCLUSIVE (user request): to = 01.12 shows data up to and including 30.11,
 * never the "to" day itself. Internally every DateRange is inclusive; these convert at the edges.
 */
export const lastDayBefore = (to) => addDays(to, -1)
/** The "to" field value for a range whose last included day is `lastDay`. */
export const toFieldFor = (lastDay) => addDays(lastDay, 1)
/** Inclusive range → what the from/to fields hold. */
export const toFields = (r) => ({ from: r.from, to: toFieldFor(r.to) })

/** Standard presets resolved against a "today" value inclusive. */
export function resolveStandardPreset(preset, today) {
  switch (preset) {
    case 'today':
      return { from: today, to: today }
    case 'yesterday': {
      const y = addDays(today, -1)
      return { from: y, to: y }
    }
    case 'last7':
      return { from: addDays(today, -6), to: today }
    case 'currentMonth':
      return { from: startOfMonth(today), to: today }
  }
}

/**
 * "Dataset üzrə son 7 gün": end = last date in dataset,
 * start = max(first date, last − 6 days). Never extends before the dataset start.
 * Returns null for an empty dataset (no invented range).
 */
export function datasetLast7(bounds) {
  if (!bounds) return null
  return { from: maxDate(bounds.first, addDays(bounds.last, -6)), to: bounds.last }
}

/**
 * The "today" that standard presets use for a dataset:
 * DEMO → fixed reference date; IMPORTED → actual Asia/Baku date.
 */
export function presetToday(dataset, actualToday) {
  return dataset === 'demo' ? DEMO_REFERENCE_DATE : actualToday
}

/**
 * Range used when the date fields are empty (user request: the filter starts empty):
 * from the first day of the dataset to "today" (DEMO reference date / last imported day).
 * Returns null when IMPORTED is empty (empty state instead of an invented range).
 */
export function defaultRange(dataset, actualToday, importedBounds) {
  if (dataset === 'demo') return { from: DEMO_START_DATE, to: presetToday('demo', actualToday) }
  return importedBounds ? { from: importedBounds.first, to: importedBounds.last } : null
}

/**
 * Effective (inclusive) range of the date fields: an empty "from" starts at the dataset start, an
 * empty "to" ends at "today" (included); a filled "to" is exclusive — its day is not included.
 * A "to" before the dataset start yields an empty-data range, never a swapped one.
 */
export function effectiveRange(
  selected,
  fallback,
) {
  const from = selected.from ?? fallback?.from
  const to = selected.to ? lastDayBefore(selected.to) : fallback?.to
  if (!from || !to) return null
  return from <= to ? { from, to } : { from: to, to }
}

/** Which preset (if any) produces exactly this range — used to label the picker. */
export function matchPreset(
  range,
  dataset,
  actualToday,
  importedBounds,
) {
  const today = presetToday(dataset, actualToday)
  if (dataset === 'imported') {
    const d = datasetLast7(importedBounds)
    if (d && d.from === range.from && d.to === range.to) return 'datasetLast7'
  }
  for (const p of STANDARD_PRESETS) {
    const r = resolveStandardPreset(p, today)
    if (r.from === range.from && r.to === range.to) return p
  }
  return 'custom'
}
