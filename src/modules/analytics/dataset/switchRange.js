import { eachDay } from '../utils/dates'

/** Days in a range without any non-null value — drives the partial-data banner. A real 0 counts as data. */
export function missingDaysInRange(
  range,
  rows,
) {
  const present = new Set(rows.filter((r) => r.value !== null).map((r) => r.date))
  return eachDay(range.from, range.to).filter((d) => !present.has(d))
}
