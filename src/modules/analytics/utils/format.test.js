import { describe, expect, it } from 'vitest'
import { formatNumber, THOUSANDS_SEPARATOR as S } from './format'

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
