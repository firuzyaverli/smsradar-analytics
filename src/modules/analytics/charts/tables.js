import { formatDisplayDate } from '../utils/dates'
import { formatNumber } from '../utils/format'

/** Table view of a time chart: one row per day, one column per series; null → "—". */
export function timeTable(data) {
  return {
    columns: ['Tarix', ...data.series.map((s) => s.name)],
    rows: data.categories.map((d, i) => [formatDisplayDate(d), ...data.series.map((s) => formatNumber(s.data[i] ?? null))]),
  }
}

export function donutTable(data) {
  return { columns: ['Status', 'Say'], rows: data.labels.map((l, i) => [l, formatNumber(data.values[i] ?? null)]) }
}
