import { describe, expect, it } from 'vitest'
import { parseFilters, serializeFilters } from '../../utils/urlFilters'
import {
  cardRelationOf,
  chartTrendData,
  drillParams,
  drillTitleOf,
  formatDuration,
  formatShare,
  LIFECYCLE_EXPORT_COLUMNS,
  lifecycleExportColumns,
  lifecycleExportFileName,
  lifecycleExportInfo,
  lifecycleQueryOf,
  modeLabelOf,
} from './model'

const DAY = 86_400_000

describe('lifecycle page model', () => {
  it('formats durations with the registry units (30-day month, 365-day year); null → —', () => {
    expect(formatDuration(null)).toBe('—')
    expect(formatDuration(0)).toBe('1 gündən az')
    expect(formatDuration(DAY - 1)).toBe('1 gündən az')
    expect(formatDuration(DAY)).toBe('1 gün')
    expect(formatDuration(30 * DAY)).toBe('1 ay')
    expect(formatDuration(365 * DAY + 35 * DAY)).toBe('1 il 1 ay 5 gün')
  })

  it('share: null-safe, one decimal with a comma', () => {
    expect(formatShare(1, 3)).toBe('33,3%')
    expect(formatShare(0, 0)).toBe('—')
  })

  const month = (m, counts) => ({ month: m, buckets: Object.entries(counts).map(([id, count]) => ({ id, label: id, count })) })

  it('month-flow chart: a column per group, categories stacked, month names only, unknown hidden when empty', () => {
    const d = chartTrendData('frequencyFlow', [
      month('2026-11', { P1: 1, P2: 2, P3_PLUS: 1, UNKNOWN: 0 }),
      month('2026-12', { P1: 0, P2: 1, P3_PLUS: 3, UNKNOWN: 0 }),
    ])
    expect(d.groups.map((g) => [g.label, g.series.length])).toEqual([['Deaktiv olan', 3]])
    expect(d.titles).toEqual(['Noyabr 2026', 'Dekabr 2026'])
    expect(d.categories).toEqual(["Noy '26", "Dek '26"])
    expect(new Set(d.series.map((s) => s.color)).size).toBe(3)
    expect(d.drillOf('P2', 1)).toEqual({ chartId: 'frequencyFlow', categoryId: 'P2', mode: '2026-12' })
  })

  it('main chart (Aylıq hərəkət): registered / activated / deactivated by reason, active at month end', () => {
    const counts = { REGISTERED: 9, NEW: 4, RETURNING: 2, USER_CANCELLED: 2, NO_BALANCE: 1, ADMIN_DEACTIVATED: 0, OTHER: 0, UNKNOWN: 0 }
    const d = chartTrendData('monthlyFlow', [{ ...month('2026-09', counts), activeEnd: 103, activeStart: 100 }])
    expect(d.groups.map((g) => [g.label, g.series.map((s) => s.id)])).toEqual([
      ['Qeydiyyatdan keçən', ['REGISTERED']],
      ['Aktiv olan', ['NEW', 'RETURNING']],
      ['Deaktiv olan', ['USER_CANCELLED', 'NO_BALANCE', 'ADMIN_DEACTIVATED']],
    ])
    expect(d.tooltip(0).map((r) => [r.name, r.value, Boolean(r.indent)])).toEqual([
      ['Qeydiyyatdan keçən', '9', false],
      ['Aktiv olan', '6', false],
      ['Yeni (ilk dəfə)', '4', true],
      ['Qayıdan', '2', true],
      ['Deaktiv olan', '3', false],
      ['İstifadəçi deaktiv edib', '2', true],
      ['Balans yoxdur', '1', true],
      ['Admin / call center deaktiv edib', '0', true],
      ['Ay sonu aktiv', '103 (+3)', false],
    ])
    expect(d.table.columns.at(0)).toBe('Ay')
    expect(d.table.columns.slice(-2)).toEqual(['Ay sonu aktiv', 'Aktivlərdə dəyişmə'])
    expect(d.table.rows[0].slice(-2)).toEqual(['103', '+3'])
    expect(d.chips.map((s) => s.id).at(-1)).toBe('ACTIVE_END')
    expect(d.drillOf('ACTIVE_END', 0)).toEqual({ chartId: 'monthly', categoryId: 'ACTIVE_END', mode: '2026-09' })
    expect(d.drillOf('NO_BALANCE', 0)).toEqual({ chartId: 'monthlyFlow', categoryId: 'NO_BALANCE', mode: '2026-09' })
    expect(d.notes).toEqual([null])
    const partial = chartTrendData('monthlyFlow', [{ ...month('2026-12', counts), activeEnd: 1, activeStart: 1, partial: true }])
    expect(partial.notes).toEqual(['Ay hələ bitməyib — vəziyyət tarixinədək'])
    expect(partial.titles).toEqual(['Dekabr 2026'])
  })

  it('drill title names the group of a month-flow category; the mode label is the month', () => {
    expect(drillTitleOf({ chartId: 'monthlyFlow', categoryId: 'NO_BALANCE', mode: '2026-09' })).toBe('Aylıq hərəkət — Deaktiv olan: Balans yoxdur')
    expect(drillTitleOf({ chartId: 'monthlyFlow', categoryId: 'REGISTERED', mode: '2026-09' })).toBe('Aylıq hərəkət — Qeydiyyatdan keçən')
    expect(modeLabelOf('monthlyFlow', '2026-09')).toBe('Sentyabr 2026')
  })

  it('Avtomobil / Vəsiqələr count subscriptions: drill titles and export columns say so', () => {
    const query = { service: 'VEHICLES' }
    expect(drillTitleOf({ cardId: 'total', query })).toBe('Ümumi abunəliklər')
    expect(drillTitleOf({ chartId: 'monthlyFlow', categoryId: 'REGISTERED', mode: '2026-09', query })).toBe('Aylıq hərəkət — Yeni əlavə olunan')
    expect(drillTitleOf({ cardId: 'total', query: { service: 'LICENSES' } })).toBe('Ümumi abunəliklər')
    const headers = lifecycleExportColumns('VEHICLES').map((c) => c.header)
    expect(headers.slice(0, 3)).toEqual(['Abunəlik ID', 'Abunəlik', 'User ID'])
    expect(headers).toContain('Əlavə olunub')
    expect(LIFECYCLE_EXPORT_COLUMNS.map((c) => c.header)).not.toContain('Abunəlik ID')
  })

  it('query defaults: Premium, latest as-of, all users', () => {
    expect(lifecycleQueryOf({ dataset: 'demo' })).toEqual({ dataset: 'demo', service: 'PREMIUM', asOf: '2026-12-03', population: 'ALL' })
  })

  it('drill target → service params and title', () => {
    expect(drillParams({ cardId: 'active' })).toEqual({ cardId: 'active' })
    expect(drillParams({ chartId: 'tenure', categoryId: 'UNKNOWN', mode: 'totalActive' })).toEqual({ chartId: 'tenure', categoryId: 'UNKNOWN', mode: 'totalActive' })
    expect(drillTitleOf({ chartId: 'frequency', categoryId: 'P2' })).toBe('Keçmiş istifadəçilər — neçə dəfə istifadə edib — 2 dəfə')
  })

  it('export: full phone column, info sheet and file name', () => {
    const query = { dataset: 'demo', service: 'EXAM', asOf: '2025-01-15', population: 'ALL' }
    const drill = { chartId: 'completedDuration', categoryId: 'UNKNOWN', mode: 'firstPeriod' }
    expect(LIFECYCLE_EXPORT_COLUMNS.find((c) => c.header === 'Mobil').value({ phone: '994501234567' })).toBe('994501234567')
    const info = Object.fromEntries(lifecycleExportInfo({ query, drill, search: '', rowCount: 7, exportedAt: new Date('2026-12-04T08:00:00Z') }))
    expect(info['Xidmət']).toBe('İmtahan')
    expect(info['Hesablama rejimi']).toBe('İlk dövr')
    expect(info['Sətir sayı']).toBe('7')
    expect(info).not.toHaveProperty('Populyasiya') // the page has no population filter
    expect(info['Mənbə']).toBe('SMSRadar istifadəçi bazası (bütün panellərlə eyni; tarixçə 30.06.2024 – 03.12.2026)')
    expect(lifecycleExportFileName(query, drill)).toBe('smsradar-abunelik-analitikasi_EXAM_2025-01-15_completedDuration-UNKNOWN-firstPeriod.xlsx')
  })
})

describe('card relations', () => {
  const cards = Object.fromEntries(
    Object.entries({ active: 1531, everUsed: 4269, former: 2738, neverSubscribed: 5731, singlePeriodInactive: 2046, returningActive: 394 }).map(([k, value]) => [k, { value }]),
  )
  it('explains why the six cards do not add up to the total', () => {
    expect(cardRelationOf('active', cards, 10000)).toBe('Ümumi istifadəçilərin 15,3%-i')
    expect(cardRelationOf('everUsed', cards, 10000)).toBe('= 1 531 hazırda aktiv + 2 738 əvvəllər istifadə edib')
    expect(cardRelationOf('singlePeriodInactive', cards, 10000)).toBe('2 738 "əvvəllər istifadə edib" içindən · 74,7%')
    expect(cardRelationOf('returningActive', cards, 10000)).toBe('1 531 "hazırda aktiv" içindən · 25,7%')
    expect(cardRelationOf('neverSubscribed', { neverSubscribed: { value: null } }, 10)).toBeNull()
  })
})

describe('lifecycle URL params', () => {
  const parse = (q) => parseFilters('lifecycle', new URLSearchParams(q))
  it('uses the same datasets as every page: demo (default) and imported', () => {
    expect(parse('').filters.dataset).toBe('demo')
    expect(parse('dataset=imported').filters.dataset).toBe('imported')
    expect(parse('dataset=lifecycleDemo').dropped).toEqual(['dataset'])
    expect(serializeFilters({ dataset: 'demo', service: 'EXAM' }).toString()).toBe('service=EXAM')
  })
  it('validates as-of inside the history and the enums', () => {
    // the base's history: its first registration (30.06.2024) … the last day
    expect(parse('asOf=2024-06-30').filters.asOf).toBe('2024-06-30')
    expect(parse('asOf=2024-06-29').dropped).toEqual(['asOf'])
    expect(parse('asOf=2026-12-04').dropped).toEqual(['asOf'])
    // No population filter on the page: any population param (old links) is dropped.
    expect(parse('population=EVER_PAID').dropped).toEqual(['population'])
    expect(parse('service=TAXI&population=EVER_PAID&tenureMode=totalActive&completedDurationMode=x').filters).toEqual({
      dataset: 'demo',
      tenureMode: 'totalActive',
    })
    expect(parse('service=VEHICLES').filters.service).toBe('VEHICLES')
    expect(parse('service=LICENSES').filters.service).toBe('LICENSES')
  })
  it('the old separate lifecycleDemo dataset is gone everywhere', () => {
    expect(parseFilters('users', new URLSearchParams('dataset=lifecycleDemo')).filters.dataset).toBe('demo')
  })
})

