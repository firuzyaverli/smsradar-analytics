import { describe, expect, it } from 'vitest'
import { pageCount, pageWindow } from '../../utils/pagination'
import { detailExportFileName, detailInfoRows, nextSort } from './detailModel'

describe('pagination window', () => {
  it('first, last, current ±1 with gaps', () => {
    expect(pageWindow(1, 1)).toEqual([1])
    expect(pageWindow(1, 3)).toEqual([1, 2, 3])
    expect(pageWindow(5, 10)).toEqual([1, null, 4, 5, 6, null, 10])
    expect(pageWindow(10, 10)).toEqual([1, null, 9, 10])
    // user, 12.12.2026: "1 2 3 4", never "1 2 … 4"
    expect(pageWindow(1, 4)).toEqual([1, 2, 3, 4])
    expect(pageWindow(1, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(pageWindow(3, 10)).toEqual([1, 2, 3, 4, null, 10])
  })
  it('pageCount never returns 0', () => {
    expect(pageCount(0, 20)).toBe(1)
    expect(pageCount(41, 20)).toBe(3)
  })
})

describe('sort toggle', () => {
  it('same column flips; new date column starts DESC, other columns ASC', () => {
    expect(nextSort({ by: 'chargedAt', order: 'desc' }, 'chargedAt', ['chargedAt'])).toEqual({ by: 'chargedAt', order: 'asc' })
    expect(nextSort({ by: 'userId', order: 'asc' }, 'chargedAt', ['chargedAt'])).toEqual({ by: 'chargedAt', order: 'desc' })
    expect(nextSort({ by: 'chargedAt', order: 'desc' }, 'status', ['chargedAt'])).toEqual({ by: 'status', order: 'asc' })
  })
})

describe('detail export metadata', () => {
  it('file name has no user input; info sheet never contains search values', () => {
    expect(detailExportFileName('istifadeciler', 'demo', '2026-11-01', '2026-11-30')).toBe('smsradar-istifadeciler_demo_2026-11-01_2026-11-30.xlsx')
    const rows = detailInfoRows({
      title: 'İstifadəçilər',
      dataset: 'demo',
      from: '2026-11-01',
      to: '2026-11-30',
      filters: [['Platforma', 'iOS']],
      sensitiveApplied: true,
      rowCount: 12,
      exportedAt: new Date('2026-12-02T08:00:00Z'),
    })
    expect(rows).toContainEqual(['Platforma', 'iOS'])
    expect(rows).toContainEqual(['Axtarış', 'Tətbiq edilib (axtarış dəyəri faylda saxlanmır)'])
    expect(rows).toContainEqual(['Sətir sayı', '12'])
    expect(rows).toContainEqual(['Tarix intervalı', '01.11.2026 – 30.11.2026'])
  })

  it('no start date chosen: neither the file name nor the info sheet names one (17.12.2026)', () => {
    expect(detailExportFileName('umumi-statistika', 'demo', undefined, '2026-12-17')).toBe('smsradar-umumi-statistika_demo_2026-12-17-dek.xlsx')
    const rows = detailInfoRows({ title: 'x', dataset: 'demo', from: undefined, to: '2026-12-17', filters: [], sensitiveApplied: false, rowCount: 1, exportedAt: new Date('2026-12-17T08:00:00Z') })
    expect(rows).toContainEqual(['Tarix intervalı', '17.12.2026-dək'])
  })
})
