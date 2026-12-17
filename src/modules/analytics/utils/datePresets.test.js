import { describe, expect, it } from 'vitest'
import {
  datasetLast7,
  defaultRange,
  DEMO_REFERENCE_DATE,
  DEMO_START_DATE,
  effectiveRange,
  matchPreset,
  presetToday,
  resolveStandardPreset,
} from './datePresets'

describe('DEMO presets use the fixed reference date 03.12.2026', () => {
  const today = presetToday('demo', '2026-12-02')

  it('ignores the system clock', () => {
    expect(today).toBe(DEMO_REFERENCE_DATE)
    expect(presetToday('demo', '2030-01-01')).toBe('2026-12-03')
  })

  it.each([
    ['today', '2026-12-03', '2026-12-03'],
    ['yesterday', '2026-12-02', '2026-12-02'],
    ['last7', '2026-11-27', '2026-12-03'],
    ['currentMonth', '2026-12-01', '2026-12-03'],
  ])('%s → %s – %s', (preset, from, to) => {
    expect(resolveStandardPreset(preset, today)).toEqual({ from, to })
  })
})

describe('IMPORTED standard presets use the actual Asia/Baku date', () => {
  it('last 7 days counts back from the real today', () => {
    expect(resolveStandardPreset('last7', presetToday('imported', '2026-12-02'))).toEqual({
      from: '2026-11-26',
      to: '2026-12-02',
    })
  })
})

describe('"Dataset üzrə son 7 gün" (v1.4 §1)', () => {
  it('clamps to the dataset start when the dataset has fewer than 7 days', () => {
    expect(datasetLast7({ first: '2026-11-01', last: '2026-11-05' })).toEqual({ from: '2026-11-01', to: '2026-11-05' })
  })

  it('takes the last 7 calendar days of a longer dataset', () => {
    expect(datasetLast7({ first: '2026-10-01', last: '2026-11-06' })).toEqual({ from: '2026-10-31', to: '2026-11-06' })
  })

  it('does not invent a range for an empty dataset', () => {
    expect(datasetLast7(null)).toBeNull()
  })
})

describe('empty date fields (open range)', () => {
  const bounds = { first: '2026-11-01', last: '2026-11-06' }

  it('default = whole dataset: DEMO 01.06 → reference day, IMPORTED first → last day', () => {
    expect(defaultRange('demo', '2026-12-02', bounds)).toEqual({ from: DEMO_START_DATE, to: DEMO_REFERENCE_DATE })
    expect(defaultRange('imported', '2026-12-02', bounds)).toEqual({ from: '2026-11-01', to: '2026-11-06' })
    expect(defaultRange('imported', '2026-12-02', null)).toBeNull()
  })

  it('an empty bound falls back to the dataset start / today', () => {
    const all = defaultRange('demo', '2026-12-02', null)
    expect(effectiveRange({}, all)).toEqual({ from: '2026-01-01', to: '2026-12-03' })
    // "to" = the last included day: 30.11 → up to 30.11; one day = the same date twice
    expect(effectiveRange({ to: '2026-11-30' }, all)).toEqual({ from: '2026-01-01', to: '2026-11-30' })
    expect(effectiveRange({ from: '2026-11-01', to: '2026-11-30' }, all)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(effectiveRange({ from: '2026-11-20', to: '2026-11-20' }, all)).toEqual({ from: '2026-11-20', to: '2026-11-20' })
    expect(effectiveRange({ from: '2026-11-15' }, all)).toEqual({ from: '2026-11-15', to: '2026-12-03' })
    // "to" before the data start: an empty-data range, never swapped
    expect(effectiveRange({ to: '2025-12-01' }, all)).toEqual({ from: '2025-12-01', to: '2025-12-01' })
  })

  it('labels a range with its preset or custom', () => {
    expect(matchPreset({ from: '2026-11-27', to: '2026-12-03' }, 'demo', '2026-12-02', null)).toBe('last7')
    expect(matchPreset({ from: '2026-11-01', to: '2026-11-06' }, 'imported', '2026-12-02', bounds)).toBe('datasetLast7')
    expect(matchPreset({ from: '2026-11-03', to: '2026-11-04' }, 'demo', '2026-12-02', null)).toBe('custom')
  })
})
