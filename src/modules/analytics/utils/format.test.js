import { describe, expect, it } from 'vitest'
import { formatNumber, formatShare, THOUSANDS_SEPARATOR as S } from './format'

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

describe('shares — az-AZ comma, each share honestly rounded (user, 21.12.2026)', () => {
  it('formatShare: comma, one decimal, — on a 0 base', () => {
    expect(formatShare(217, 1000)).toBe('21,7%')
    expect(formatShare(0, 5)).toBe('0,0%')
    expect(formatShare(5, 5)).toBe('100,0%')
    expect(formatShare(1, 0)).toBe('—')
  })

  it('rounds half up exactly, never to make the parts sum to 100,0%', () => {
    expect(formatShare(5654, 10_000)).toBe('56,5%') // was 56,6%
    expect(formatShare(405, 10_000)).toBe('4,1%') // was 4,0%; a float gives 4.0499…
    expect(formatShare(7825, 10_000)).toBe('78,3%') // was 78,2%
    expect([1, 1, 1].map((n) => formatShare(n, 3))).toEqual(['33,3%', '33,3%', '33,3%'])
  })
})
