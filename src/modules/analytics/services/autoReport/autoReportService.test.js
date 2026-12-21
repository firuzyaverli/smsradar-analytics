import { beforeAll, describe, expect, it } from 'vitest'
import { AUTO_REPORT_PRICES } from '../../mock/autoReports'
import { DEMO_CONFIG } from '../../mock/config'
import { getDemoDataset } from '../../mock/generator'
import { ALL_ATTEMPTS, AUTO_REPORT_CARDS, AUTO_REPORT_CATEGORIES } from '../../registry/autoReportMetrics'
import { calendarDateOf, eachDay } from '../../utils/dates'
import { createAnalyticsService } from '../analyticsService'

/**
 * Avto hesabat: a one-time paid report, not a subscription. Every number
 * of the tab is computed from the same base as the panels (users + report payment attempts) and
 * equals its list, the daily metrics and Ümumi statistika.
 */

const CONFIG = { ...DEMO_CONFIG, baseUsers: 400 }
const AS_OF = CONFIG.referenceDate
const q = (extra = {}) => ({ dataset: 'demo', asOf: AS_OF, ...extra })

let svc
let ds
const metric = (date, key) => ds.dailyMetrics.find((m) => m.date === date && m.metricKey === key)?.value
const rowsTotal = async (extra) => (await svc.getAutoReportRows(q({ ...extra, limit: 1 }))).data.total

beforeAll(() => {
  svc = createAnalyticsService({ getDb: () => Promise.reject(new Error('no db')), now: () => new Date('2026-12-03T10:00:00Z'), demoConfig: CONFIG })
  ds = getDemoDataset(CONFIG)
})

describe('Avto hesabat data (one base)', () => {
  it('every attempt belongs to a registered user, after registration; a 3 / 6 AZN package; Uğurlu or Uğursuz', () => {
    const users = new Map(ds.users.map((u) => [u.userId, u]))
    expect(ds.autoReports.length).toBeGreaterThan(100)
    for (const r of ds.autoReports) {
      const u = users.get(r.userId)
      expect(u).toBeDefined()
      expect(r.attemptedAt > u.registeredAt).toBe(true)
      expect(r.amount).toBe(AUTO_REPORT_PRICES[r.package])
      expect(['SUCCESS', 'FAILED']).toContain(r.status)
      expect(Boolean(r.errorCode)).toBe(r.status === 'FAILED')
      // paid from one of the three sources; the card only while the user has one; the error fits the method
      expect(['VIRTUAL_BALANCE', 'MOBILE_BALANCE', 'BANK_CARD']).toContain(r.method)
      const day = calendarDateOf(r.attemptedAt)
      if (r.method === 'BANK_CARD') expect(u.cardPeriods.some((p) => p.from <= day && (!p.until || p.until > day))).toBe(true)
      if (['PAYMENT_DECLINED', 'CARD_EXPIRED'].includes(r.errorCode)) expect(r.method).toBe('BANK_CARD')
      if (r.errorCode === 'INSUFFICIENT_BALANCE') expect(r.method).not.toBe('BANK_CARD')
    }
    expect(new Set(ds.autoReports.map((r) => r.transactionId)).size).toBe(ds.autoReports.length)
    // a user can check several cars
    const sold = new Map()
    for (const r of ds.autoReports) if (r.status === 'SUCCESS') sold.set(r.userId, (sold.get(r.userId) ?? 0) + 1)
    expect([...sold.values()].some((n) => n > 1)).toBe(true)
  })

  it('daily metrics: the day\'s attempts = successful + failed; sold reports are cumulative', () => {
    let prev = null
    for (const day of eachDay(CONFIG.from, CONFIG.to)) {
      const today = ds.autoReports.filter((r) => calendarDateOf(r.attemptedAt) === day)
      const ok = today.filter((r) => r.status === 'SUCCESS')
      expect(metric(day, 'auto_report_attempts')).toBe(today.length)
      expect(metric(day, 'auto_report_successful')).toBe(ok.length)
      expect(metric(day, 'auto_report_failed')).toBe(today.length - ok.length)
      expect(metric(day, 'auto_report_total')).toBe(metric(day, 'auto_report_azn3') + metric(day, 'auto_report_azn6'))
      if (prev) expect(metric(day, 'auto_report_total')).toBe(metric(prev, 'auto_report_total') + ok.length)
      prev = day
    }
  })
})

describe('Avto hesabat service', () => {
  it('cards: total = Uğurlu + Uğursuz, Uğurlu = 3 AZN + 6 AZN = the panels\' sold reports on that day', async () => {
    for (const asOf of [CONFIG.from, '2026-09-15', AS_OF]) {
      const { cards } = (await svc.getAutoReportSummary(q({ asOf }))).data
      expect(cards.total).toBe(cards.success + cards.failed)
      expect(cards.success).toBe(cards.successAzn3 + cards.successAzn6)
      expect(cards.successAzn3, asOf).toBe(metric(asOf, 'auto_report_azn3'))
      expect(cards.successAzn6, asOf).toBe(metric(asOf, 'auto_report_azn6'))
      expect(cards.success, asOf).toBe(metric(asOf, 'auto_report_total'))
      // users: everyone who tried either bought or did not; repeat buyers are buyers
      const tried = new Set(ds.autoReports.filter((r) => calendarDateOf(r.attemptedAt) <= asOf).map((r) => r.userId)).size
      expect(cards.buyers + cards.failedOnly).toBe(tried)
      expect(cards.repeatBuyers).toBeLessThanOrEqual(cards.buyers)
      expect(cards.repeatBuyers).toBeGreaterThan(0)
      // like Premium: all users (= the panel's users_total) = never tried + tried
      expect(cards.tried).toBe(tried)
      expect(cards.users, asOf).toBe(metric(asOf, 'users_total'))
      expect(cards.neverTried + cards.tried).toBe(cards.users)
      // the buyers by package: only 3 AZN + only 6 AZN + both = buyers
      expect(cards.buyersAzn3Only + cards.buyersAzn6Only + cards.buyersBoth, asOf).toBe(cards.buyers)
      expect(cards.failedAzn3Only + cards.failedAzn6Only + cards.failedBoth, asOf).toBe(cards.failedOnly)
    }
  })

  it('every card = its list (same predicate)', async () => {
    const { cards } = (await svc.getAutoReportSummary(q())).data
    for (const card of AUTO_REPORT_CARDS) {
      const res = (await svc.getAutoReportRows(q({ cardId: card.id, limit: 1 }))).data
      expect(res.total, card.id).toBe(cards[card.id])
      expect(res.kind, card.id).toBe(card.kind)
    }
  })

  it('monthly: 12 months up to the as-of date, events IN each month; each category / status / all = its list', async () => {
    const { months } = (await svc.getAutoReportMonthly(q())).data
    expect(months).toHaveLength(12)
    expect(months.at(-1)).toMatchObject({ month: AS_OF.slice(0, 7), partial: true })
    const { cards } = (await svc.getAutoReportSummary(q())).data
    const inMonth = (m) => ds.autoReports.filter((r) => calendarDateOf(r.attemptedAt).slice(0, 7) === m && calendarDateOf(r.attemptedAt) <= AS_OF)
    let lastTwelve = 0
    for (const m of months) {
      const all = Object.values(m.counts).reduce((a, b) => a + b, 0)
      expect(all, m.month).toBe(inMonth(m.month).length)
      lastTwelve += all
    }
    expect(lastTwelve).toBeLessThanOrEqual(cards.total)
    const m = months.at(-2)
    for (const c of AUTO_REPORT_CATEGORIES) expect(await rowsTotal({ chartId: 'monthly', categoryId: c.id, mode: m.month }), c.id).toBe(m.counts[c.id])
    expect(await rowsTotal({ chartId: 'monthly', categoryId: 'SUCCESS', mode: m.month })).toBe(m.counts.SUCCESS_AZN_3 + m.counts.SUCCESS_AZN_6)
    expect(await rowsTotal({ chartId: 'monthly', categoryId: ALL_ATTEMPTS, mode: m.month })).toBe(inMonth(m.month).length)
  })

  it('daily: the days of a month add up to that month; each day = the daily metrics = its list', async () => {
    const monthly = (await svc.getAutoReportMonthly(q())).data.months
    const nov = monthly.find((m) => m.month === '2026-11')
    const { days, month, months } = (await svc.getAutoReportDaily(q({ month: '2026-11' }))).data
    expect(month).toBe('2026-11')
    expect(months).toEqual(monthly.map((m) => m.month))
    expect(days).toHaveLength(30)
    for (const c of AUTO_REPORT_CATEGORIES) expect(days.reduce((n, d) => n + d.counts[c.id], 0), c.id).toBe(nov.counts[c.id])
    for (const d of days) {
      const total = Object.values(d.counts).reduce((a, b) => a + b, 0)
      expect(total, d.date).toBe(metric(d.date, 'auto_report_attempts'))
      expect(d.counts.SUCCESS_AZN_3 + d.counts.SUCCESS_AZN_6, d.date).toBe(metric(d.date, 'auto_report_successful'))
      expect(d.counts.FAILED_AZN_3 + d.counts.FAILED_AZN_6, d.date).toBe(metric(d.date, 'auto_report_failed'))
    }
    const busy = days.find((d) => d.counts.FAILED_AZN_3 > 0)
    expect(await rowsTotal({ chartId: 'daily', categoryId: 'FAILED_AZN_3', mode: busy.date })).toBe(busy.counts.FAILED_AZN_3)
    // default = the as-of month, cut at the as-of date
    const current = (await svc.getAutoReportDaily(q())).data
    expect(current.month).toBe(AS_OF.slice(0, 7))
    expect(current.days.at(-1).date).toBe(AS_OF)
  })

  it('as-of cutoff: nothing after the end of the as-of day; an earlier date never has more', async () => {
    const early = (await svc.getAutoReportSummary(q({ asOf: '2026-10-31' }))).data.cards
    const late = (await svc.getAutoReportSummary(q())).data.cards
    expect(early.total).toBeLessThan(late.total)
    const rows = (await svc.getAutoReportRows(q({ asOf: '2026-10-31', cardId: 'total', limit: 100_000 }))).data.rows
    expect(rows.every((r) => calendarDateOf(r.attemptedAt) <= '2026-10-31')).toBe(true)
  })

  it('search (user ID / phone / plate / transaction) and sorting; rows carry the full phone', async () => {
    const all = (await svc.getAutoReportRows(q({ cardId: 'success', limit: 5 }))).data
    expect(all.rows.map((r) => r.attemptedAt)).toEqual([...all.rows.map((r) => r.attemptedAt)].sort().reverse()) // newest first
    const r = all.rows[0]
    expect(r.phone).toMatch(/^994\d{9}$/)
    expect((await svc.getAutoReportRows(q({ cardId: 'success', search: r.transactionId }))).data.rows.map((x) => x.transactionId)).toEqual([r.transactionId])
    const byPlate = (await svc.getAutoReportRows(q({ cardId: 'success', search: r.plate.toLowerCase() }))).data.rows
    expect(byPlate.length).toBeGreaterThan(0)
    expect(byPlate.every((x) => x.plate === r.plate)).toBe(true) // a plate's digits never match a phone
    // phone (user, 12.12.2026): 0… / 994… / bare / spaced give the same rows
    const local = r.phone.slice(3)
    const ids = async (search) => (await svc.getAutoReportRows(q({ cardId: 'success', search, limit: 100_000 }))).data.rows.map((x) => x.rowId)
    const by994 = await ids(r.phone)
    expect(by994.length).toBeGreaterThan(0)
    for (const term of [`0${local}`, local, `+994 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5, 7)} ${local.slice(7)}`]) expect(await ids(term), term).toEqual(by994)
    const buyers = (await svc.getAutoReportRows(q({ cardId: 'buyers', sort: { key: 'sold', dir: 'desc' }, limit: 10 }))).data.rows
    expect(buyers.map((u) => u.sold)).toEqual([...buyers.map((u) => u.sold)].sort((a, b) => b - a))
    expect(buyers.every((u) => u.sold === u.soldAzn3 + u.soldAzn6)).toBe(true)
  })

  it('Ümumi statistika: users with a report = "Hesabat alan istifadəçilər"; their reports = the sold reports', async () => {
    const asOf = '2026-11-30'
    const { cards } = (await svc.getAutoReportSummary(q({ asOf }))).data
    const list = (await svc.getUserRegistrations({ dataset: 'demo', from: '2000-01-01', to: asOf, page: 1, pageSize: 1_000_000 })).data
    expect(list.rows.filter((u) => u.autoReports.AZN_3 + u.autoReports.AZN_6 > 0).length).toBe(cards.buyers)
    expect(list.sums.autoReportAzn3).toBe(cards.successAzn3)
    expect(list.sums.autoReportAzn6).toBe(cards.successAzn6)
  })

  it('not a subscription: the lifecycle methods do not take it; other datasets / dates are UNAVAILABLE', async () => {
    expect((await svc.getLifecycleSummary({ dataset: 'demo', service: 'AUTO_REPORT', asOf: AS_OF, population: 'ALL' })).availability).toBe('UNAVAILABLE')
    expect((await svc.getAutoReportSummary(q({ dataset: 'imported' }))).availability).toBe('UNAVAILABLE')
    expect((await svc.getAutoReportSummary(q({ asOf: '2030-01-01' }))).availability).toBe('UNAVAILABLE')
    expect((await svc.getAutoReportRows(q({ chartId: 'monthly' }))).data.total).toBe(0) // no period → nothing
  })
})
