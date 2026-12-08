import { describe, expect, it } from 'vitest'
import { buildStatCards, NOTE_NOT_IN_DATASET, NOTE_PARTIAL } from './cards'

const row = (date, metricKey, value, datasetId = 'imported') => ({
  datasetId,
  date,
  metricKey,
  value,
  service: '',
  source: datasetId === 'demo' ? 'MOCK' : 'EXCEL_IMPORT',
  updatedAt: '2026-12-01T00:00:00Z',
})
const range = { from: '2026-11-24', to: '2026-11-30' }
const find = (cards, id) => {
  const c = cards.find((x) => x.id === id)
  if (!c) throw new Error(id)
  return c
}

describe('buildStatCards', () => {
  it('builds exactly 13 cards in spec order', () => {
    expect(buildStatCards([], 'demo', range).map((c) => c.id)).toEqual([
      'vehicles',
      'premium',
      'exam',
      'licenses',
      'card_customers',
      'lottery',
      'premium_exam',
      'auto_report',
      'users_total',
      'new_users',
      'vehicle_additions',
      'activated',
      'deactivated',
    ])
  })

  it('SNAPSHOT uses the last day only — no fallback to an earlier day', () => {
    const rows = [row('2026-11-29', 'premium_total', 100), row('2026-11-30', 'premium_total', 120)]
    const premium = find(buildStatCards(rows, 'imported', range), 'premium')
    expect(premium.period).toBe('30.11.2026 vəziyyəti')
    expect(premium.values.find((v) => v.label === 'Ümumi abunəliklər')?.value).toBe(120)
    const noLast = find(buildStatCards([row('2026-11-29', 'premium_total', 100)], 'imported', range), 'premium')
    const total = noLast.values.find((v) => v.label === 'Ümumi abunəliklər')
    expect(total?.value).toBeNull()
    expect(total?.note).toContain('30.11.2026')
  })

  it('a real 0 stays 0', () => {
    const c = find(buildStatCards([row('2026-11-30', 'card_customers_total', 0)], 'imported', range), 'card_customers')
    expect(c.values[0]?.value).toBe(0)
    expect(c.values[0]?.note).toBeUndefined()
  })

  it('Avto hesabat: the interval payment attempts — Uğurlu, Uğursuz, Cəmi cəhd (FLOW; not in Excel)', () => {
    const days = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']
    const rows = days.flatMap((d) => [row(d, 'auto_report_successful', 3, 'demo'), row(d, 'auto_report_failed', 0, 'demo'), row(d, 'auto_report_attempts', 3, 'demo')])
    const c = find(buildStatCards(rows, 'demo', range), 'auto_report')
    expect(c).toMatchObject({ title: 'Avto hesabat', kind: 'FLOW', period: '24.11.2026 – 30.11.2026' })
    expect(c.values.map((x) => [x.label, x.value])).toEqual([
      ['Uğurlu', 21],
      ['Uğursuz', 0],
      ['Cəmi cəhd', 21],
    ])
    expect(find(buildStatCards([], 'imported', range), 'auto_report').values[0]).toMatchObject({ value: null, note: NOTE_NOT_IN_DATASET })
  })

  it('IMPORTED: inactive and flow metrics are "not in dataset", never derived', () => {
    const rows = [row('2026-11-30', 'premium_active', 5), row('2026-11-30', 'premium_total', 9)]
    const cards = buildStatCards(rows, 'imported', range)
    const inactive = find(cards, 'premium').values.find((v) => v.label === 'Deaktiv abunəliklər')
    expect(inactive).toMatchObject({ value: null, availability: 'UNAVAILABLE', note: NOTE_NOT_IN_DATASET })
    expect(find(cards, 'new_users').values[0]).toMatchObject({ value: null, note: NOTE_NOT_IN_DATASET })
  })

  it('FLOW: full sum, partial interval shows no number', () => {
    const days = ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']
    const full = days.map((d) => row(d, 'new_users', 2, 'demo'))
    const card = find(buildStatCards(full, 'demo', range), 'new_users')
    expect(card.period).toBe('24.11.2026 – 30.11.2026')
    expect(card.values[0]?.value).toBe(14)
    const partial = find(buildStatCards(full.slice(1), 'demo', range), 'new_users')
    expect(partial.values[0]).toMatchObject({ value: null, availability: 'PARTIAL', note: NOTE_PARTIAL })
  })

  it('linked cards carry dataset and range; customer cards without a detail list are not clickable', () => {
    const cards = buildStatCards([], 'imported', range)
    expect(cards.filter((c) => c.link).map((c) => c.id)).toEqual([
      'vehicles',
      'premium',
      'exam',
      'licenses',
      'auto_report',
      'users_total',
      'new_users',
      'vehicle_additions',
      'activated',
      'deactivated',
    ])
    for (const id of ['card_customers', 'lottery', 'premium_exam']) expect(find(cards, id).link).toBeUndefined()
    // Avto hesabat opens its tab of Abunəlik analitikası at the card's last day (an inclusive as-of date).
    expect(find(cards, 'auto_report').link).toEqual({ pathname: '/analytics/subscription-analytics', search: '?dataset=imported&service=AUTO_REPORT&asOf=2026-11-30' })
    // Yeni istifadəçilər opens İstifadəçilər with its own Qeydiyyat tarixi.
    // Links write an exclusive "to"/"regTo": the card's last day 30.11 → 01.12.
    expect(find(cards, 'users_total').link).toEqual({ pathname: '/analytics/users', search: '?dataset=imported&regTo=2026-12-01' })
    expect(find(cards, 'new_users').link?.search).toBe('?dataset=imported&regFrom=2026-11-24&regTo=2026-12-01')
    const premium = new URLSearchParams(find(cards, 'premium').link?.search)
    expect(find(cards, 'premium').link?.pathname).toBe('/analytics/subscriptions')
    expect(Object.fromEntries(premium)).toEqual({ dataset: 'imported', from: '2026-11-24', to: '2026-12-01', service: 'PREMIUM' })
    // Aktivləşən / Deaktiv olan: Abunəliklər for the same range (its summary shows these counts)
    expect(find(cards, 'deactivated').link).toEqual({ pathname: '/analytics/subscriptions', search: '?dataset=imported&from=2026-11-24&to=2026-12-01' })
  })

  it('DEMO links omit the default dataset param', () => {
    const link = find(buildStatCards([], 'demo', range), 'new_users').link
    expect(link).toEqual({ pathname: '/analytics/users', search: '?regFrom=2026-11-24&regTo=2026-12-01' })
  })
})
