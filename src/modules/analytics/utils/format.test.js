import { describe, expect, it } from 'vitest'
import { formatNumber, formatShare, formatSharesOfWhole, THOUSANDS_SEPARATOR as S } from './format'

describe('formatNumber', () => {
  it('groups with a non-breaking space', () => expect(S).toBe('\u00A0'))
  it.each([
    [0, '0'],
    [999, '999'],
    [1000, `1${S}000`],
    [107916, `107${S}916`],
    [1234567, `1${S}234${S}567`],
    [-4200, `−4${S}200`],
    [12.6, '13'],
  ])('%s → %s', (v, s) => expect(formatNumber(v)).toBe(s))
  it('null / undefined / NaN → —', () => {
    expect(formatNumber(null)).toBe('—')
    expect(formatNumber(undefined)).toBe('—')
    expect(formatNumber(Number.NaN)).toBe('—')
  })
})

describe('shares (user, 13.12.2026: az-AZ comma everywhere, parts of a whole sum to 100,0%)', () => {
  it('formatShare: comma, one decimal, — on a 0 base', () => {
    expect(formatShare(217, 1000)).toBe('21,7%')
    expect(formatShare(1, 0)).toBe('—')
  })

  it('formatSharesOfWhole: largest remainder → exactly 100,0%', () => {
    const tenths = (xs) => xs.reduce((n, x) => n + Number(x.replace('%', '').replace(',', '')), 0)
    // naive rounding: 21,7 + 57,9 + 20,4 = 100,0 here, but 1/3 each gives 99,9 and 4808/4505/12809-like splits can give 100,1
    expect(formatSharesOfWhole([1, 1, 1])).toEqual(['33,4%', '33,3%', '33,3%'])
    expect(tenths(formatSharesOfWhole([4808, 12809, 4505]))).toBe(1000)
    expect(tenths(formatSharesOfWhole([2, 2, 2, 1, 7, 9]))).toBe(1000)
    expect(formatSharesOfWhole([5, 0, 0])).toEqual(['100,0%', '0,0%', '0,0%'])
    expect(formatSharesOfWhole([0, 0])).toEqual(['—', '—'])
  })
})
