import { describe, expect, it } from 'vitest'
import { DEMO_CONFIG } from '../mock/config'
import { getDemoDataset } from '../mock/generator'
import { SERVICES } from '../registry/enums'
import { openAnalyticsDb } from '../storage/db'
import { addDays } from '../utils/dates'
import { formatNumber } from '../utils/format'
import { chargesMonthly, subscriptionMonthly } from '../pages/Dashboard/monthlyCharts'
import { createAnalyticsService } from './analyticsService'

const NOW = new Date('2026-12-04T08:00:00Z')
const TO = DEMO_CONFIG.referenceDate // 03.12.2026 (tests pin the clock)
const svc = createAnalyticsService({ getDb: () => openAnalyticsDb(`monthly-db-${Math.random()}`), now: () => NOW })
const ds = getDemoDataset(DEMO_CONFIG)

/** A daily metric's value on a day. */
const valueOn = (key, date) => ds.dailyMetrics.find((m) => m.metricKey === key && m.date === date)?.value
/** Sum of a daily flow over [from, to]. */
const sumOf = (key, from, to) => ds.dailyMetrics.filter((m) => m.metricKey === key && m.date >= from && m.date <= to).reduce((n, m) => n + m.value, 0)
/** Last day of a month (capped at `TO`). */
const monthEnd = (month) => {
  const [y, m] = month.split('-').map(Number)
  const last = addDays(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`, -1)
  return last > TO ? TO : last
}

const res = await svc.getDashboardMonthly({ dataset: 'demo', to: TO })
const months = res.data.months

describe('Ümumi panel monthly data (getDashboardMonthly)', () => {
  it('the last 12 months up to the day; the day\'s month is not over', () => {
    expect(res.availability).toBe('SUCCESS')
    expect(res.data.to).toBe(TO)
    expect(months.map((m) => m.month)).toEqual(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map((m) => `2026-${m}`))
    expect(months.map((m) => m.partial)).toEqual([...Array(11).fill(false), true])
  })

  it('every month has its own events (the demo base covers all 12 months)', () => {
    for (const m of months) {
      expect(m.newUsers, m.month).toBeGreaterThan(0)
      expect(m.vehicleAdditions, m.month).toBeGreaterThan(0)
      expect(m.charges.SUCCESS, m.month).toBeGreaterThan(0)
      expect(m.subscriptions.PREMIUM.NEW, m.month).toBeGreaterThan(0)
    }
  })

  it('a month\'s flows add up to the change of the matching snapshot', () => {
    months.slice(1).forEach((m, k) => {
      const start = monthEnd(months[k].month) // the previous month's last day
      const end = monthEnd(m.month)
      const delta = (key) => valueOn(key, end) - valueOn(key, start)
      for (const service of SERVICES) {
        const c = m.subscriptions[service]
        expect(c.NEW + c.RETURNING - c.DELETED - c.NO_BALANCE, `${m.month} ${service}`).toBe(delta(`${service.toLowerCase()}_active`))
      }
      expect(m.cardCustomers, m.month).toBe(delta('card_customers_total'))
      expect(m.lotteryChances, m.month).toBe(delta('lottery_chances_total'))
      expect(m.premiumExam.STARTED - m.premiumExam.STOPPED, m.month).toBe(delta('premium_exam_active_users'))
    })
  })

  it('a month\'s events = the sum of its days\' flows', () => {
    for (const m of months) {
      const from = `${m.month}-01`
      const to = monthEnd(m.month)
      expect(m.newUsers, m.month).toBe(sumOf('new_users', from, to))
      expect(m.vehicleAdditions, m.month).toBe(sumOf('vehicle_additions', from, to))
      expect(m.charges.SUCCESS, m.month).toBe(sumOf('successful_charges', from, to))
      expect(m.charges.FAILED, m.month).toBe(sumOf('failed_charges', from, to))
      const activations = SERVICES.reduce((n, s) => n + m.subscriptions[s].NEW + m.subscriptions[s].RETURNING, 0)
      expect(activations, m.month).toBe(sumOf('activated_subscriptions', from, to))
    }
  })

  it('a day after the data is cut at its last day (PARTIAL); before it or Excel → UNAVAILABLE', async () => {
    const later = await svc.getDashboardMonthly({ dataset: 'demo', to: addDays(TO, 2) })
    expect(later.availability).toBe('PARTIAL')
    expect(later.data).toEqual(res.data)
    expect((await svc.getDashboardMonthly({ dataset: 'demo', to: addDays(DEMO_CONFIG.from, -1) })).availability).toBe('UNAVAILABLE')
    expect((await svc.getDashboardMonthly({ dataset: 'imported', to: TO })).availability).toBe('UNAVAILABLE')
  })

  it('an earlier day: the 12 months up to it, from the data\'s first month', async () => {
    const r = await svc.getDashboardMonthly({ dataset: 'demo', to: '2026-04-30' })
    expect(r.data.months.map((m) => m.month)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04'])
    expect(r.data.months.at(-1).partial).toBe(false)
  })

  it('chart data: one column per group, tooltip = that month only, footer = the active change', () => {
    const chart = subscriptionMonthly(months, TO, 'PREMIUM')
    expect(chart.series.map((s) => s.name)).toEqual(['Yeni', 'Qayıdan', 'Silinib', 'Balans yoxdur'])
    expect(chart.series.map((s) => s.group)).toEqual(['ACTIVATED', 'ACTIVATED', 'DEACTIVATED', 'DEACTIVATED'])
    expect(chart.titles.at(-1)).toBe('Dekabr 2026')
    expect(chart.notes.at(-1)).toBe('Ay hələ bitməyib — 03.12.2026-dək')
    expect(chart.notes[0]).toBeNull()
    const c = months[5].subscriptions.PREMIUM
    const rows = chart.tooltip(5)
    expect(rows.find((r) => r.name === 'Aktiv olan').value).toBe(formatNumber(c.NEW + c.RETURNING))
    expect(rows.at(-1).name).toBe('Aktivlərdə dəyişmə')
    expect(chart.table.rows).toHaveLength(12)
    expect(chargesMonthly(months, TO).series.map((s) => s.name)).toEqual(['Uğurlu', 'Uğursuz'])
  })
})
