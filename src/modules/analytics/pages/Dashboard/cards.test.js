import { describe, expect, it } from 'vitest'
import { buildStatCards, NOTE_DATA_FROM, NOTE_NOT_IN_DATASET, NOTE_PARTIAL } from './cards'
import { DEMO_CONFIG } from '../../mock/config'
import { getDemoDataset } from '../../mock/generator'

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
  it('builds exactly 12 cards in spec order (Premium + İmtahan card commented out)', () => {
    expect(buildStatCards([], 'demo', range).map((c) => c.id)).toEqual([
      'users_total',
      'vehicles',
      'licenses',
      'premium',
      'exam',
      'card_customers',
      'lottery',
      'auto_report',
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

  it('Avtomobillər: Aktiv / Balans yoxdur / Silinən (outside Ümumi) / Ümumi; Vəsiqələr Silinən, Premium / İmtahan Deaktiv', () => {
    const rows = [row('2026-11-30', 'vehicles_active', 7, 'demo'), row('2026-11-30', 'vehicles_no_balance', 3, 'demo'), row('2026-11-30', 'vehicles_inactive', 25, 'demo'), row('2026-11-30', 'vehicles_total', 10, 'demo')]
    const cards = buildStatCards(rows, 'demo', range)
    expect(find(cards, 'vehicles').values.map((x) => [x.label, x.value])).toEqual([
      ['Aktiv abunəliklər', 7],
      ['Balans yoxdur', 3],
      ['Silinən', 25],
      ['Ümumi abunəliklər', 10],
    ])
    expect(find(cards, 'vehicles').values[2].note).toBe('Ümumi-yə daxil deyil')
    for (const id of ['premium', 'exam']) expect(find(cards, id).values.map((x) => x.label), id).toEqual(['Aktiv abunəliklər', 'Balans yoxdur', 'Deaktiv abunəliklər', 'Ümumi abunəliklər'])
    // user, 14.12.2026: a deactivated license is deleted — the same name as everywhere
    expect(find(cards, 'licenses').values.map((x) => x.label)).toEqual(['Aktiv abunəliklər', 'Balans yoxdur', 'Silinən', 'Ümumi abunəliklər'])
  })

  it('Ümumi istifadəçilər: two types — Aktiv and Silinmiş; the big number = Ümumi', () => {
    const rows = [row('2026-11-30', 'users_active', 90, 'demo'), row('2026-11-30', 'users_inactive', 10, 'demo'), row('2026-11-30', 'users_total', 100, 'demo')]
    expect(find(buildStatCards(rows, 'demo', range), 'users_total').values.map((x) => [x.label, x.value])).toEqual([
      ['Aktiv istifadəçilər', 90],
      ['Silinmiş istifadəçilər', 10],
      ['Ümumi istifadəçilər', 100],
    ])
  })

  it('a real 0 stays 0', () => {
    const c = find(buildStatCards([row('2026-11-30', 'card_customers_total', 0)], 'imported', range), 'card_customers')
    expect(c.values.at(-1)?.value).toBe(0)
    expect(c.values.at(-1)?.note).toBeUndefined()
  })

  it('Kart müştəriləri: Aktiv kart, Kartı silinmiş, Ümumi (the big number); Excel has only Ümumi', () => {
    const rows = [row('2026-11-30', 'card_customers_active', 70, 'demo'), row('2026-11-30', 'card_customers_deleted', 30, 'demo'), row('2026-11-30', 'card_customers_total', 100, 'demo')]
    expect(find(buildStatCards(rows, 'demo', range), 'card_customers').values.map((x) => [x.label, x.value])).toEqual([
      ['Aktiv kart', 70],
      ['Kartı silinmiş', 30],
      ['Ümumi', 100],
    ])
    const imported = find(buildStatCards([row('2026-11-30', 'card_customers_total', 100)], 'imported', range), 'card_customers')
    expect(imported.values[0]).toMatchObject({ value: null, note: NOTE_NOT_IN_DATASET })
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
    // the data starts inside the interval: the note gives the first possible date (BUG-03, 17.12.2026)
    const partial = find(buildStatCards(full.slice(1), 'demo', range), 'new_users')
    expect(partial.values[0]).toMatchObject({ value: null, availability: 'PARTIAL', note: NOTE_DATA_FROM('2026-11-25') })
    expect(NOTE_DATA_FROM('2026-11-25')).toContain('25.11.2026')
    // a day missing in the middle: another start date would not help
    const gap = find(buildStatCards(full.filter((_, i) => i !== 3), 'demo', range), 'new_users')
    expect(gap.values[0]).toMatchObject({ value: null, availability: 'PARTIAL', note: NOTE_PARTIAL })
  })

  it('every card is linked and carries dataset and range', () => {
    const cards = buildStatCards([], 'imported', range)
    expect(cards.filter((c) => c.link).map((c) => c.id)).toEqual([
      'users_total',
      'vehicles',
      'licenses',
      'premium',
      'exam',
      'card_customers',
      'lottery',
      'auto_report',
      'new_users',
      'vehicle_additions',
      'activated',
      'deactivated',
    ])
    // Kart müştəriləri / Loto (user, 12.12.2026): Ümumi statistika with its own filter at the last day
    expect(find(cards, 'card_customers').link).toEqual({ pathname: '/analytics/users', search: '?dataset=imported&card=ADDED&regTo=2026-11-30' })
    expect(find(cards, 'lottery').link).toEqual({ pathname: '/analytics/users', search: '?dataset=imported&lottery=WITH&regTo=2026-11-30' })
    // Avto hesabat opens its tab of Abunəlik analitikası at the card's last day (an inclusive as-of date).
    expect(find(cards, 'auto_report').link).toEqual({ pathname: '/analytics/subscription-analytics', search: '?dataset=imported&service=AUTO_REPORT&asOf=2026-11-30' })
    // Yeni istifadəçilər opens İstifadəçilər with its own Qeydiyyat tarixi.
    // Links write "to"/"regTo" = the card's last day (30.11).
    expect(find(cards, 'users_total').link).toEqual({ pathname: '/analytics/users', search: '?dataset=imported&regTo=2026-11-30' })
    expect(find(cards, 'new_users').link?.search).toBe('?dataset=imported&regFrom=2026-11-24&regTo=2026-11-30')
    const premium = new URLSearchParams(find(cards, 'premium').link?.search)
    expect(find(cards, 'premium').link?.pathname).toBe('/analytics/subscriptions')
    expect(Object.fromEntries(premium)).toEqual({ dataset: 'imported', from: '2026-11-24', to: '2026-11-30', service: 'PREMIUM' })
    // Aktivləşən / Deaktiv olan (user, 12.12.2026): each opens its own event list with its own filter
    expect(find(cards, 'activated').link).toEqual({ pathname: '/analytics/events', search: '?dataset=imported&from=2026-11-24&to=2026-11-30&eventGroup=activation' })
    expect(find(cards, 'deactivated').link).toEqual({ pathname: '/analytics/events', search: '?dataset=imported&from=2026-11-24&to=2026-11-30&eventGroup=deactivation' })
  })

  it('DEMO links omit the default dataset param', () => {
    const link = find(buildStatCards([], 'demo', range), 'new_users').link
    expect(link).toEqual({ pathname: '/analytics/users', search: '?regFrom=2026-11-24&regTo=2026-11-30' })
  })
})

describe('a past range: snapshot cards are the state on its last day, not today', () => {
  const ds = getDemoDataset(DEMO_CONFIG)
  const valueOn = (key, date) => ds.dailyMetrics.find((m) => m.metricKey === key && m.date === date)?.value
  const cardsFor = (r) => buildStatCards(ds.dailyMetrics.filter((m) => m.date >= r.from && m.date <= r.to), 'demo', r)
  const past = { from: '2026-03-01', to: '2026-03-31' }
  const pastCards = cardsFor(past)
  const todayCards = cardsFor({ from: DEMO_CONFIG.from, to: DEMO_CONFIG.to })
  const SNAPSHOT_KEYS = {
    users_total: ['users_active', 'users_inactive', 'users_total'],
    vehicles: ['vehicles_active', 'vehicles_no_balance', 'vehicles_inactive', 'vehicles_total'],
    licenses: ['licenses_active', 'licenses_no_balance', 'licenses_inactive', 'licenses_total'],
    premium: ['premium_active', 'premium_no_balance', 'premium_inactive', 'premium_total'],
    exam: ['exam_active', 'exam_no_balance', 'exam_inactive', 'exam_total'],
    card_customers: ['card_customers_active', 'card_customers_deleted', 'card_customers_total'],
    lottery: ['lottery_users_total', 'lottery_chances_total'],
  }

  it('every snapshot value = the demo base on 31.03.2026, labelled "31.03.2026 vəziyyəti"', () => {
    for (const [id, keys] of Object.entries(SNAPSHOT_KEYS)) {
      const card = find(pastCards, id)
      expect(card.period, id).toBe('31.03.2026 vəziyyəti')
      expect(card.values.map((x) => x.value), id).toEqual(keys.map((k) => valueOn(k, past.to)))
    }
  })

  it('the headline numbers differ from today (the base grows over the year)', () => {
    for (const id of ['users_total', 'vehicles', 'card_customers']) {
      expect(find(pastCards, id).values.at(-1).value, id).toBeLessThan(find(todayCards, id).values.at(-1).value)
    }
  })
})
