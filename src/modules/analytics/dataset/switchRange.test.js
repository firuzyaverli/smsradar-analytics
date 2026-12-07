import { describe, expect, it } from 'vitest'
import { missingDaysInRange } from './switchRange'

const range = { from: '2026-11-24', to: '2026-11-26' }
const row = (date, value) => ({ date, value })

describe('missing days of a range', () => {
  it('reports days without a value; a real 0 counts as data', () => {
    expect(missingDaysInRange(range, [row('2026-11-24', 1)])).toEqual(['2026-11-25', '2026-11-26'])
    expect(missingDaysInRange(range, [row('2026-11-24', 0), row('2026-11-25', null)])).toEqual(['2026-11-25', '2026-11-26'])
  })
})
