import { describe, expect, it } from 'vitest'
import {
  addDays,
  calendarDateOf,
  dayBoundsUtc,
  diffDays,
  eachDay,
  formatDisplayDate,
  formatDisplayDateTime,
  isValidCalendarDate,
  todayIn,
  zonedTimeToUtc,
} from './dates'

describe('calendar dates', () => {
  it('validates real calendar dates only', () => {
    expect(isValidCalendarDate('2026-11-30')).toBe(true)
    expect(isValidCalendarDate('2026-02-29')).toBe(false)
    expect(isValidCalendarDate('2028-02-29')).toBe(true)
    expect(isValidCalendarDate('2026-13-01')).toBe(false)
    expect(isValidCalendarDate('30.11.2026')).toBe(false)
    expect(isValidCalendarDate('2026-11-30T00:00')).toBe(false)
    expect(isValidCalendarDate(20261130)).toBe(false)
  })

  it('does day arithmetic across month and year ends', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(diffDays('2026-11-24', '2026-11-30')).toBe(6)
    expect(eachDay('2026-11-29', '2026-12-02')).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02'])
    expect(eachDay('2026-11-02', '2026-11-01')).toEqual([])
  })

  it('formats DD.MM.YYYY', () => {
    expect(formatDisplayDate('2026-11-01')).toBe('01.11.2026')
  })
})

describe('Asia/Baku business day (IANA, not a hard-coded offset)', () => {
  it('assigns instants to the Baku calendar day', () => {
    // Baku is UTC+4: 19:59:59Z is still 30.11 23:59:59 local; 20:00:00Z is 01.12 00:00 local.
    expect(calendarDateOf('2026-11-30T19:59:59.999Z')).toBe('2026-11-30')
    expect(calendarDateOf('2026-11-30T20:00:00.000Z')).toBe('2026-12-01')
    expect(calendarDateOf('2026-11-30T00:00:00.000Z')).toBe('2026-11-30')
    expect(calendarDateOf('2026-11-29T21:00:00.000Z')).toBe('2026-11-30')
  })

  it('computes half-open day bounds [00:00, next 00:00)', () => {
    const { start, end } = dayBoundsUtc('2026-11-30')
    expect(start.toISOString()).toBe('2026-11-29T20:00:00.000Z')
    expect(end.toISOString()).toBe('2026-11-30T20:00:00.000Z')
    expect(calendarDateOf(start)).toBe('2026-11-30')
    expect(calendarDateOf(new Date(end.getTime() - 1))).toBe('2026-11-30')
    expect(calendarDateOf(end)).toBe('2026-12-01')
  })

  it('resolves "today" from a clock instant', () => {
    expect(todayIn(new Date('2026-12-01T21:30:00Z'))).toBe('2026-12-02')
    expect(todayIn(new Date('2026-12-01T19:30:00Z'))).toBe('2026-12-01')
  })

  it('round-trips wall-clock time and uses the zone database for other zones', () => {
    expect(zonedTimeToUtc('2026-11-15', 3600).toISOString()).toBe('2026-11-14T21:00:00.000Z')
    expect(formatDisplayDateTime('2026-11-14T21:00:00.000Z')).toBe('15.11.2026 01:00:00')
    // A DST zone proves the offset is resolved per instant, not fixed.
    expect(zonedTimeToUtc('2026-07-01', 0, 'Europe/Berlin').toISOString()).toBe('2026-06-30T22:00:00.000Z')
    expect(zonedTimeToUtc('2026-12-01', 0, 'Europe/Berlin').toISOString()).toBe('2026-11-30T23:00:00.000Z')
  })
})
