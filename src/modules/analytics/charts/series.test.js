import { describe, expect, it } from 'vitest'
import { MESSAGES } from '../registry/labels'
import { buildChargeStack, buildEventBars, buildStatusDonut, buildSubscriptionLines, chartAvailability, unavailableMessage } from './series'
import { CHARGE_STACK_ORDER } from './palette'
import { donutTable, timeTable } from './tables'

const row = (date, metricKey, value) => ({
  date,
  metricKey,
  value,
  datasetId: 'imported',
  service: '',
  source: 'EXCEL_IMPORT',
  updatedAt: '2026-12-01T00:00:00Z',
})
const range = { from: '2026-11-01', to: '2026-11-03' }

describe('chartAvailability', () => {
  const s = (data) => ({ name: 'x', color: '#000', data })
  it('no number at all → UNAVAILABLE', () => expect(chartAvailability([s([null, null])], 2)).toBe('UNAVAILABLE'))
  it('a missing day → PARTIAL', () => expect(chartAvailability([s([1, null])], 2)).toBe('PARTIAL'))
  it('only real zeros → EMPTY (0 is data)', () => expect(chartAvailability([s([0, 0])], 2)).toBe('EMPTY'))
  it('all days → SUCCESS', () => expect(chartAvailability([s([0, 3])], 2)).toBe('SUCCESS'))
  it('a day is covered when any series has it', () => expect(chartAvailability([s([1, null]), s([null, 2])], 2)).toBe('SUCCESS'))
})

describe('buildSubscriptionLines', () => {
  it('DEMO: active, inactive (dashed) and total', () => {
    const d = buildSubscriptionLines([], 'premium', 'demo', range)
    expect(d.series.map((s) => s.name)).toEqual(['Aktiv', 'Deaktiv', 'Hamısı'])
    expect(d.series[1]?.dash).toBeGreaterThan(0)
    expect(d.categories).toEqual(['2026-11-01', '2026-11-02', '2026-11-03'])
  })

  it('IMPORTED: inactive is not drawn and never computed as total − active', () => {
    const rows = [row('2026-11-01', 'premium_active', 5), row('2026-11-01', 'premium_total', 9)]
    const d = buildSubscriptionLines(rows, 'premium', 'imported', range)
    expect(d.series.map((s) => s.name)).toEqual(['Aktiv', 'Hamısı'])
    expect(d.unavailableSeries).toEqual(['Deaktiv'])
    expect(d.series[0]?.data).toEqual([5, null, null])
    expect(d.availability).toBe('PARTIAL')
  })

  it('missing days stay null (gaps), never 0', () => {
    const d = buildSubscriptionLines([row('2026-11-02', 'exam_total', 0)], 'exam', 'imported', range)
    expect(d.series.find((s) => s.name === 'Hamısı')?.data).toEqual([null, 0, null])
  })
})

describe('unavailableMessage', () => {
  it('distinguishes "not in this dataset" from "no data in range"', () => {
    expect(unavailableMessage({ categories: [], series: [], unavailableSeries: ['Yeni istifadəçilər'], availability: 'UNAVAILABLE' })).toBe(
      MESSAGES.metricUnavailableForDataset,
    )
    expect(unavailableMessage({ categories: [], series: [{ name: 'a', color: '#000', data: [null] }], unavailableSeries: [], availability: 'UNAVAILABLE' })).toBe(
      MESSAGES.noDataInRange,
    )
  })
})

describe('count charts', () => {
  it('charge stack shows only statuses that occur, in validated order', () => {
    const d = buildChargeStack([
      { date: '2026-11-01', counts: { SUCCESS: 3, FAILED: 1, PENDING: 0, UNKNOWN: 0 } },
      { date: '2026-11-02', counts: { SUCCESS: 2, FAILED: 0, PENDING: 0, UNKNOWN: 0 } },
    ])
    expect(d.series.map((s) => s.name)).toEqual(['Uğurlu', 'Uğursuz'])
    expect(CHARGE_STACK_ORDER.indexOf('SUCCESS')).toBeLessThan(CHARGE_STACK_ORDER.indexOf('FAILED'))
    expect(d.series[1]?.data).toEqual([1, 0])
  })

  it('charge days outside the data are null (PARTIAL), not 0', () => {
    const d = buildChargeStack([
      { date: '2026-11-30', counts: { SUCCESS: 1, FAILED: 0, PENDING: 0, UNKNOWN: 0 } },
      { date: '2026-12-01', counts: null },
    ])
    expect(d.series[0]?.data).toEqual([1, null])
    expect(d.availability).toBe('PARTIAL')
  })

  it('no attempts at all keeps a zero series → EMPTY, not UNAVAILABLE', () => {
    const d = buildChargeStack([{ date: '2026-11-01', counts: { SUCCESS: 0, FAILED: 0, PENDING: 0, UNKNOWN: 0 } }])
    expect(d.series).toHaveLength(1)
    expect(d.availability).toBe('EMPTY')
  })

  it('event bars always show activation and deactivation', () => {
    const d = buildEventBars([{ date: '2026-11-01', counts: { activation: 2, deactivation: 0 } }])
    expect(d.series.map((s) => s.name)).toEqual(['Aktivləşmə', 'Deaktivləşmə'])
    expect(d.availability).toBe('SUCCESS')
  })
})

describe('buildStatusDonut', () => {
  it('omits zero statuses and keeps the fixed order', () => {
    const d = buildStatusDonut({ INACTIVE: 4, ACTIVE: 10, PENDING: 0 }, 'SUCCESS')
    expect(d.labels).toEqual(['Aktiv', 'Deaktiv'])
    expect(d.values).toEqual([10, 4])
  })
  it('Gözləmədə is merged into Balans yoxdur, Ləğv edilib into Deaktiv', () => {
    const d = buildStatusDonut({ ACTIVE: 10, PENDING: 2, NO_BALANCE: 3, INACTIVE: 4, CANCELLED: 5, UNKNOWN: 1 }, 'SUCCESS')
    expect(d.labels).toEqual(['Aktiv', 'Balans yoxdur', 'Deaktiv', 'Naməlum'])
    expect(d.values).toEqual([10, 5, 9, 1])
    expect(d.labels).not.toContain('Gözləmədə')
    expect(d.labels).not.toContain('Ləğv edilib')
  })
  it('null distribution → UNAVAILABLE', () => expect(buildStatusDonut(null, 'UNAVAILABLE').availability).toBe('UNAVAILABLE'))
  it('all zero → EMPTY', () => expect(buildStatusDonut({ ACTIVE: 0 }, 'EMPTY').availability).toBe('EMPTY'))
})

describe('table views', () => {
  it('time table: DD.MM.YYYY dates, null → —', () => {
    const t = timeTable(buildSubscriptionLines([row('2026-11-01', 'premium_total', 1200)], 'premium', 'imported', range))
    expect(t.columns).toEqual(['Tarix', 'Aktiv', 'Hamısı'])
    expect(t.rows[0]?.[0]).toBe('01.11.2026')
    expect(t.rows[0]?.[1]).toBe('—')
    expect(t.rows[1]?.[2]).toBe('—')
  })
  it('donut table', () => {
    expect(donutTable(buildStatusDonut({ ACTIVE: 3 }, 'SUCCESS')).rows).toEqual([['Aktiv', '3']])
  })
})
