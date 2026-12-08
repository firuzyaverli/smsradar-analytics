import { formatNumber } from '../utils/format'

/** Table view of the status donut (month charts carry their own table: charts/monthly.js). */
export function donutTable(data) {
  return { columns: ['Status', 'Say'], rows: data.labels.map((l, i) => [l, formatNumber(data.values[i] ?? null)]) }
}
