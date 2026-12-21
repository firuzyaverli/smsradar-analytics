import { describe, expect, it } from 'vitest'
import { DEMO_CONFIG } from '../mock/config'
import { getDemoDataset } from '../mock/generator'
import { calendarDateOf, liveMomentLabel } from '../utils/dates'
import { createAnalyticsService } from './analyticsService'

/**
 * The live app (user, 10.12.2026): the real panel shows the base as of the current moment (hour,
 * minute, second), so today holds only what happened so far, on every page.
 */
const CONFIG = { ...DEMO_CONFIG, baseUsers: 400 }
const TODAY = CONFIG.to
const NOON = '2026-12-03T08:00:00.000Z' // 12:00 in Baku
const EVENING = '2026-12-03T14:00:00.000Z' // 18:00 in Baku

const liveService = (iso) => createAnalyticsService({ getDb: () => Promise.reject(new Error('no db')), now: () => new Date(iso), demoConfig: CONFIG, live: true })
const live = (iso) => getDemoDataset({ ...CONFIG, cutoffAt: iso })

describe('live: the base as of the current moment', () => {
  it('nothing after the current moment exists yet; earlier days never change', () => {
    expect(TODAY).toBe(calendarDateOf(new Date(NOON)))
    const ds = live(NOON)
    const full = getDemoDataset(CONFIG)
    for (const [list, time] of [
      [ds.users, (u) => u.registeredAt],
      [ds.subscriptions, (s) => s.createdAt],
      [ds.subscriptionEvents, (e) => e.occurredAt],
      [ds.charges, (c) => c.chargedAt],
      [ds.vehicleAdditions, (v) => v.addedAt],
      [ds.autoReports, (r) => r.attemptedAt],
    ]) {
      expect(list.length).toBeGreaterThan(0)
      expect(list.every((x) => time(x) < NOON)).toBe(true)
    }
    // up to now nothing differs from the full day, and the days before are the same
    expect(ds.subscriptionEvents.length).toBeLessThan(full.subscriptionEvents.length)
    expect(ds.subscriptionEvents.map((e) => e.subscriptionId + e.occurredAt)).toEqual(full.subscriptionEvents.filter((e) => e.occurredAt < NOON).map((e) => e.subscriptionId + e.occurredAt))
    const yesterday = (d) => d.dailyMetrics.filter((m) => m.date === '2026-12-02').map((m) => `${m.metricKey}=${m.value}`)
    expect(yesterday(ds)).toEqual(yesterday(full))
    // a status today = the last change up to now
    const last = new Map()
    for (const e of ds.subscriptionEvents) last.set(e.subscriptionId, e.status)
    for (const s of ds.snapshotsOn(TODAY).slice(0, 3000)) if (last.has(s.subscriptionId)) expect(s.status, s.subscriptionId).toBe(last.get(s.subscriptionId))
    // later in the day there is more
    expect(live(EVENING).users.length).toBeGreaterThan(ds.users.length)
    expect(live(EVENING).charges.length).toBeGreaterThan(ds.charges.length)
  })

  it('today, every page shows the same numbers as of now (Ümumi panel = getSubscriptionSummary = diagram = Abunəlik analitikası)', async () => {
    const svc = liveService(NOON)
    const ds = live(NOON)
    for (const [service, p] of [['PREMIUM', 'premium'], ['EXAM', 'exam'], ['VEHICLES', 'vehicles'], ['LICENSES', 'licenses']]) {
      const metrics = (await svc.getDailyMetrics({ dataset: 'demo', from: TODAY, to: TODAY })).data
      const m = (k) => metrics.find((x) => x.metricKey === `${p}_${k}`)?.value ?? 0
      const panel = [m('total'), m('active'), m('no_balance'), m('inactive')]
      const sum = (await svc.getSubscriptionSummary({ dataset: 'demo', from: TODAY, to: TODAY, service })).data
      const life = (await svc.getLifecycleSummary({ dataset: 'demo', service, asOf: TODAY, population: 'ALL' })).data.subscribed
      const dist = (await svc.getSubscriptionStatusDistribution({ dataset: 'demo', date: TODAY, service })).data
      expect([sum.total, sum.active, sum.noBalance, sum.deleted], service).toEqual(panel)
      // Avtomobillər: the analytics' tree is the base (Ümumi); Silinən is outside it (user, 12.12.2026)
      expect([life.total, life.parts.active, life.parts.noBalance, life.parts.deactivated], service).toEqual(service === 'VEHICLES' ? [...panel.slice(0, 3), 0] : panel)
      expect(Object.values(dist).reduce((a, b) => a + b, 0), service).toBe(panel[0])
      // = the live base itself (not the full day)
      expect(m('active'), service).toBe(ds.snapshotsOn(TODAY).filter((s) => s.service === service && s.status === 'ACTIVE').length)
    }
    // both pages say the same moment: 12:00 in Baku
    const metricsResult = await svc.getDailyMetrics({ dataset: 'demo', from: TODAY, to: TODAY })
    const lifeResult = await svc.getLifecycleSummary({ dataset: 'demo', service: 'VEHICLES', asOf: TODAY, population: 'ALL' })
    expect(svc.isLive).toBe(true)
    expect(liveMomentLabel(TODAY, metricsResult.generatedAt, svc.isLive)).toBe('03.12.2026 12:00')
    expect(liveMomentLabel(TODAY, lifeResult.generatedAt, svc.isLive)).toBe('03.12.2026 12:00')
    expect(liveMomentLabel('2026-12-02', metricsResult.generatedAt, svc.isLive)).toBeNull() // a past day: the day's end
    // "Son yenilənmə" for a past as-of = the live moment too, never a future time (bug 3)
    for (const asOf of ['2026-11-15', '2026-12-02']) {
      const past = await svc.getLifecycleSummary({ dataset: 'demo', service: 'PREMIUM', asOf, population: 'ALL' })
      expect(past.generatedAt, asOf).toBe(lifeResult.generatedAt)
      expect(Date.parse(past.generatedAt), asOf).toBeLessThanOrEqual(Date.parse(metricsResult.generatedAt))
    }
    const users = (await svc.getDailyMetrics({ dataset: 'demo', from: TODAY, to: TODAY })).data.find((x) => x.metricKey === 'users_total').value
    expect((await svc.getLifecycleSummary({ dataset: 'demo', service: 'PREMIUM', asOf: TODAY, population: 'ALL' })).data.total).toBe(users)
    expect(users).toBe(ds.users.length)
    // Avtomobillər / Vəsiqələr start from the same users, like Premium
    for (const service of ['VEHICLES', 'LICENSES']) {
      const d = (await svc.getLifecycleSummary({ dataset: 'demo', service, asOf: TODAY, population: 'ALL' })).data
      expect(d.users.total, service).toBe(users)
      expect(d.users.owners + d.users.none, service).toBe(users)
    }
  }, 60_000)
})

describe('a new live minute (bug 9: no full recompute)', () => {
  it('month charts after the clock moves = a fresh service at the new moment', async () => {
    let now = NOON
    const ticking = createAnalyticsService({ getDb: () => Promise.reject(new Error('no db')), now: () => new Date(now), demoConfig: CONFIG, live: true })
    for (const service of ['PREMIUM', 'VEHICLES']) {
      const q = { dataset: 'demo', service, asOf: TODAY, population: 'ALL' }
      now = NOON
      for (const chartId of ['monthlyFlow', 'frequencyFlow']) await ticking.getChartTrend({ ...q, chartId })
      now = EVENING
      for (const chartId of ['monthlyFlow', 'frequencyFlow']) {
        const moved = (await ticking.getChartTrend({ ...q, chartId })).data
        const fresh = (await liveService(EVENING).getChartTrend({ ...q, chartId })).data
        expect(moved, `${service} ${chartId}`).toEqual(fresh)
      }
      expect((await ticking.getLifecycleSummary(q)).data).toEqual((await liveService(EVENING).getLifecycleSummary(q)).data)
    }
  }, 60_000)
})

describe('Aylıq hərəkət adds up to getSubscriptionSummary deletions (user, 10.12.2026)', () => {
  it('Deaktiv olan (istifadəçi + admin) + "back" = "Aktiv ikən", the separate line = "Balans yoxdur ikən"; Aktiv olan − Deaktiv olan = Aktivlərdə dəyişmə — every service', async () => {
    const svc = liveService(EVENING)
    let notActive = 0
    for (const service of ['PREMIUM', 'EXAM', 'VEHICLES', 'LICENSES']) {
      const trend = await svc.getChartTrend({ dataset: 'demo', service, asOf: TODAY, chartId: 'monthlyFlow' })
      for (const [month, from, to] of [
        ['2026-11', '2026-11-01', '2026-11-30'],
        ['2026-12', '2026-12-01', TODAY],
      ]) {
        const m = trend.data.months.find((x) => x.month === month)
        const count = (id) => m.buckets.find((b) => b.id === id)?.count ?? 0
        const panel = (await svc.getSubscriptionSummary({ dataset: 'demo', service, from, to })).data
        expect(count('USER_CANCELLED') + count('ADMIN_DEACTIVATED') + m.deactivatedBack, `${service} ${month}`).toBe(panel.deletionsFromActive)
        expect(m.deletedNotActive, `${service} ${month}`).toBe(panel.deletionsFromNoBalance)
        notActive += m.deletedNotActive
      }
      // the month identity (user, 12.12.2026), every month of the chart
      for (const m of trend.data.months) {
        const activated = m.buckets.filter((b) => b.id === 'NEW' || b.id === 'RETURNING').reduce((n, b) => n + b.count, 0)
        const deactivated = m.buckets.filter((b) => !['REGISTERED', 'NEW', 'RETURNING'].includes(b.id)).reduce((n, b) => n + b.count, 0)
        expect(activated - deactivated, `${service} ${m.month}`).toBe(m.activeEnd - m.activeStart)
      }
    }
    expect(notActive).toBeGreaterThan(0)
  })
})
