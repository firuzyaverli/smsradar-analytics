import { describe, expect, it } from 'vitest'
import {
  aggregateFlow,
  aggregateSnapshot,
  aggregateUniqueFromDailyOnly,
  aggregateUniqueFromIds,
  isDataPresent,
  seriesAvailability,
} from './aggregation'

const d = (date, value) => ({ date, value })

describe('SNAPSHOT', () => {
  it('uses the last day of the interval and never sums', () => {
    const r = aggregateSnapshot([d('2026-11-01', 100), d('2026-11-02', 120), d('2026-11-03', 110)], '2026-11-01', '2026-11-03')
    expect(r.value).toBe(110)
    expect(r.availability).toBe('SUCCESS')
  })

  it('does not fall back to an earlier day when the last day is missing', () => {
    const r = aggregateSnapshot([d('2026-11-01', 100), d('2026-11-02', 120)], '2026-11-01', '2026-11-03')
    expect(r.value).toBeNull()
    expect(r.availability).toBe('UNAVAILABLE')
    expect(r.reason).toBe('LAST_DAY_MISSING')
  })

  it('treats a real 0 on the last day as data', () => {
    const r = aggregateSnapshot([d('2026-11-03', 0)], '2026-11-01', '2026-11-03')
    expect(r.value).toBe(0)
    expect(isDataPresent(r.availability)).toBe(true)
  })
})

describe('FLOW', () => {
  it('sums all days of a complete interval', () => {
    const r = aggregateFlow([d('2026-11-01', 3), d('2026-11-02', 0), d('2026-11-03', 4)], '2026-11-01', '2026-11-03')
    expect(r).toMatchObject({ value: 7, availability: 'SUCCESS', missingDays: [] })
  })

  it('does not present a partial sum as the full result', () => {
    const r = aggregateFlow([d('2026-11-01', 3), d('2026-11-03', 4)], '2026-11-01', '2026-11-03')
    expect(r.value).toBeNull()
    expect(r.availability).toBe('PARTIAL')
    expect(r.partialValue).toBe(7)
    expect(r.missingDays).toEqual(['2026-11-02'])
  })

  it('all-zero interval is EMPTY (data exists), all-null is UNAVAILABLE', () => {
    expect(aggregateFlow([d('2026-11-01', 0), d('2026-11-02', 0)], '2026-11-01', '2026-11-02')).toMatchObject({
      value: 0,
      availability: 'EMPTY',
    })
    expect(aggregateFlow([d('2026-11-01', null)], '2026-11-01', '2026-11-02')).toMatchObject({
      value: null,
      availability: 'UNAVAILABLE',
    })
  })
})

describe('UNIQUE_FLOW', () => {
  it('counts distinct IDs over the interval: {A,B} + {A,C} = 3, not 4', () => {
    const day1 = ['A', 'B']
    const day2 = ['A', 'C']
    expect(aggregateUniqueFromIds([...day1, ...day2]).value).toBe(3)
  })

  it('never sums daily unique aggregates over a multi-day interval', () => {
    const r = aggregateUniqueFromDailyOnly([d('2026-11-01', 2), d('2026-11-02', 2)], '2026-11-01', '2026-11-02')
    expect(r.value).toBeNull()
    expect(r.reason).toBe('DETAIL_REQUIRED')
  })

  it('shows a single day daily unique as-is', () => {
    expect(aggregateUniqueFromDailyOnly([d('2026-11-01', 2)], '2026-11-01', '2026-11-01').value).toBe(2)
  })
})

describe('null vs 0 (approved scenarios)', () => {
  it('all values null → no data', () => {
    expect(seriesAvailability([d('2026-11-01', null), d('2026-11-02', null)])).toBe('UNAVAILABLE')
  })
  it('actual value 0 → data exists', () => {
    const a = seriesAvailability([d('2026-11-01', 0)])
    expect(a).toBe('EMPTY')
    expect(isDataPresent(a)).toBe(true)
  })
  it('some days null, others numbers → partial', () => {
    expect(seriesAvailability([d('2026-11-01', null), d('2026-11-02', 5)])).toBe('PARTIAL')
  })
})
