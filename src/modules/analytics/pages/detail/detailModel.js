import { DATASET_LABELS } from '../../registry/labels'
import { isOneOf } from '../../registry/enums'
import { lastDayBefore } from '../../utils/datePresets'
import { formatDisplayDate, formatDisplayDateTime, formatDisplayRange } from '../../utils/dates'

/** Initial detail export limit (spec §11–12); exceeding it asks for a narrower interval. */
export const DETAIL_EXPORT_LIMIT = 100_000

/** URL params a structured (non-sensitive) filter field owns. */
export function paramsOf(f) {
  if (f.kind === 'sensitive') return []
  return f.kind === 'dateRange' ? [f.fromParam, f.toParam] : [f.param]
}

/** Human value of a dateRange filter for the export info sheet. */
export function formatOpenRange(from, to) {
  // "to" is exclusive — the text names the last included day.
  const last = to ? lastDayBefore(to) : undefined
  if (from && last) return formatDisplayRange(from, last)
  if (from) return `${formatDisplayDate(from)}-dən`
  return `${formatDisplayDate(last ?? '')}-dək`
}

export function detailExportFileName(slug, dataset, from, to) {
  return `smsradar-${slug}_${dataset}_${from}_${to}.xlsx`
}

/**
 * Info sheet of a detail export. Structured filters are listed by label; free-text, phone
 * and DQN inputs are only reported as "applied" — their values never go into the file.
 */
export function detailInfoRows(ctx

) {
  return [
    ['Hesabat', ctx.title],
    ['Mənbə', DATASET_LABELS[ctx.dataset]],
    ['Tarix intervalı', formatDisplayRange(ctx.from, ctx.to)],
    ...ctx.filters.map(([k, v]) => [k, v]),
    ['Axtarış', ctx.sensitiveApplied ? 'Tətbiq edilib (axtarış dəyəri faylda saxlanmır)' : 'Yoxdur'],
    ['Sətir sayı', String(ctx.rowCount)],
    ['Export vaxtı', formatDisplayDateTime(ctx.exportedAt)],
    ['Qeyd', 'Telefon nömrələri maskalanıb. Məbləğ və maliyyə məlumatı yoxdur.'],
  ]
}

/** Toggle rule for sortable headers: same column flips; a new column starts DESC for dates, ASC otherwise. */
export function nextSort(current, key, dateKeys) {
  if (current.by === key) return { by: key, order: current.order === 'asc' ? 'desc' : 'asc' }
  return { by: key, order: dateKeys.includes(key) ? 'desc' : 'asc' }
}

/** URL param → enum value (the URL is already validated; this narrows the type). */
export function asEnum(values, v) {
  return isOneOf(values, v) ? v : undefined
}

export const optionsOf = (values, labels) => values.map((v) => [v, labels[v]])

/** Active structured filters as [label, human value] (export info sheet, Set log). Sensitive inputs never appear. */
export function describeFilters(fields, params) {
  const out = []
  for (const f of fields) {
    if (f.kind === 'sensitive') continue
    if (f.kind === 'dateRange') {
      const from = params[f.fromParam]
      const to = params[f.toParam]
      if (from || to) out.push([f.label, formatOpenRange(from, to)])
      continue
    }
    const v = params[f.param]
    if (v === undefined) continue
    out.push([f.label, f.kind === 'select' ? (f.options.find(([o]) => o === v)?.[1] ?? v) : v])
  }
  return out
}
