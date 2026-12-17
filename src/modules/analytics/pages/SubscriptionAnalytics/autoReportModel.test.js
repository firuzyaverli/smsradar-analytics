import { describe, expect, it } from 'vitest'
import { autoReportDailyData, autoReportDrillKind, autoReportDrillTitle, autoReportMonthlyData } from './autoReportModel'

const counts = (s3, s6, f3, f6) => ({ SUCCESS_AZN_3: s3, SUCCESS_AZN_6: s6, FAILED_AZN_3: f3, FAILED_AZN_6: f6 })

describe('Avto hesabat chart data', () => {
  it('months: Uğurlu / Uğursuz columns with 3 / 6 AZN stacked; the tooltip = that month only + Cəmi cəhd', () => {
    const data = autoReportMonthlyData([
      { month: '2026-11', counts: counts(10, 4, 2, 1), partial: false },
      { month: '2026-12', counts: counts(3, 1, 0, 1), partial: true },
    ])
    expect(data.categories).toEqual(['Noy', 'Dek'])
    expect(data.groups.map((g) => [g.label, g.series.map((s) => s.name)])).toEqual([
      ['Uğurlu', ['Uğurlu 3 AZN', 'Uğurlu 6 AZN']],
      ['Uğursuz', ['Uğursuz 3 AZN', 'Uğursuz 6 AZN']],
    ])
    expect(data.tooltip(0).map((r) => [r.name, r.value])).toEqual([
      ['Uğurlu', '14'],
      ['Uğurlu 3 AZN', '10'],
      ['Uğurlu 6 AZN', '4'],
      ['Uğursuz', '3'],
      ['Uğursuz 3 AZN', '2'],
      ['Uğursuz 6 AZN', '1'],
      ['Cəmi cəhd', '17'],
    ])
    expect(data.notes).toEqual([null, 'Ay hələ bitməyib — vəziyyət tarixinədək'])
    expect(data.chips.map((c) => c.id)).toEqual(['SUCCESS_AZN_3', 'SUCCESS_AZN_6', 'FAILED_AZN_3', 'FAILED_AZN_6', 'SUCCESS', 'FAILED', 'ALL'])
    expect(data.drillOf('SUCCESS', 1)).toEqual({ chartId: 'monthly', categoryId: 'SUCCESS', mode: '2026-12' })
    expect(data.table.columns[0]).toBe('Ay')
    expect(data.table.rows[0].at(-1)).toBe('17')
  })

  it('days: the day number on the axis, the date in the tooltip / table; drill = that day', () => {
    const data = autoReportDailyData([
      { date: '2026-12-01', counts: counts(1, 0, 0, 0) },
      { date: '2026-12-02', counts: counts(0, 2, 1, 0) },
    ])
    expect(data.categories).toEqual(['1', '2'])
    expect(data.titles).toEqual(['01.12.2026', '02.12.2026'])
    expect(data.table.columns[0]).toBe('Gün')
    expect(data.drillOf('FAILED_AZN_3', 1)).toEqual({ chartId: 'daily', categoryId: 'FAILED_AZN_3', mode: '2026-12-02' })
  })

  it('drill titles and kinds', () => {
    expect(autoReportDrillTitle({ cardId: 'successAzn6' })).toBe('Uğurlu — 6 AZN')
    expect(autoReportDrillTitle({ chartId: 'monthly', categoryId: 'FAILED_AZN_3', mode: '2026-11' })).toBe('Aylar üzrə ödəniş cəhdləri — Uğursuz: 3 AZN')
    expect(autoReportDrillTitle({ chartId: 'daily', categoryId: 'ALL', mode: '2026-11-02' })).toBe('Günlər üzrə ödəniş cəhdləri — Cəmi cəhd')
    expect(autoReportDrillKind({ cardId: 'buyers' })).toBe('USER')
    expect(autoReportDrillKind({ cardId: 'failed' })).toBe('ATTEMPT')
  })
})
