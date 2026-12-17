import { describe, expect, it } from 'vitest'
import { DEMO_CONFIG } from '../mock/config'
import { dedupeCharges, getDemoDataset, isActivation, isDeactivation } from '../mock/generator'
import { openAnalyticsDb } from '../storage/db'
import { calendarDateOf } from '../utils/dates'
import { createAnalyticsService } from './analyticsService'

const NOW = new Date('2026-12-02T08:00:00Z')
const CONFIG = { ...DEMO_CONFIG, baseUsers: 300 }
let n = 0
const makeService = () => {
  const db = openAnalyticsDb(`agg-db-${++n}-${Math.random()}`)
  return createAnalyticsService({ getDb: () => db, now: () => NOW, demoConfig: CONFIG })
}

describe('Dashboard aggregate methods (DEMO)', () => {
  it('status distribution = the Ümumi panel cards (same units: Premium / İmtahan users, no deleted vehicles)', async () => {
    const svc = makeService()
    const date = '2026-11-30'
    for (const [service, p] of [['PREMIUM', 'premium'], ['EXAM', 'exam'], ['LICENSES', 'licenses'], ['VEHICLES', 'vehicles']]) {
      const dist = await svc.getSubscriptionStatusDistribution({ dataset: 'demo', date, service })
      expect(dist.availability, service).toBe('SUCCESS')
      const keys = ['active', 'no_balance', 'inactive', 'total'].map((k) => p + '_' + k)
      const metrics = await svc.getDailyMetrics({ dataset: 'demo', from: date, to: date, metricKeys: keys })
      const val = (k) => metrics.data.find((m) => m.metricKey === p + '_' + k)?.value ?? 0
      const d = dist.data ?? {}
      const total = Object.values(d).reduce((a, b) => a + (b ?? 0), 0)
      expect(d.ACTIVE ?? 0, service).toBe(val('active'))
      expect((d.NO_BALANCE ?? 0) + (d.PENDING ?? 0), service).toBe(val('no_balance')) // Gözləmədə = Balans yoxdur
      // Avtomobillər: the distribution = the base (Ümumi); Silinən (vehicles_inactive) is outside it
      expect((d.INACTIVE ?? 0) + (d.CANCELLED ?? 0), service).toBe(service === 'VEHICLES' ? 0 : val('inactive'))
      expect(total, service).toBe(val('total'))
    }
  })

  it('event series equals activated/deactivated subscription events per day', async () => {
    const svc = makeService()
    const from = '2026-11-24'
    const to = '2026-11-30'
    const res = await svc.getSubscriptionEventSeries({ dataset: 'demo', from, to, service: 'EXAM' })
    expect(res.data.map((d) => d.date)).toHaveLength(7)
    const ds = getDemoDataset(CONFIG)
    const inDay = (iso, d) => calendarDateOf(new Date(iso)) === d
    for (const day of res.data) {
      const events = ds.subscriptionEvents.filter((e) => e.service === 'EXAM' && inDay(e.occurredAt, day.date))
      expect(day.counts).toEqual({
        activation: events.filter(isActivation).length,
        deactivation: events.filter(isDeactivation).length,
      })
    }
  })

  it('charge series sums to the deduplicated attempts of the interval', async () => {
    const svc = makeService()
    const res = await svc.getChargeStatusSeries({ dataset: 'demo', from: CONFIG.from, to: CONFIG.to })
    const sum = res.data.reduce((a, d) => a + Object.values(d.counts ?? {}).reduce((x, y) => x + y, 0), 0)
    const charges = dedupeCharges(getDemoDataset(CONFIG).charges)
    expect(sum).toBe(charges.length)
  })

  it('days outside the DEMO interval are null, not 0', async () => {
    const svc = makeService()
    const res = await svc.getChargeStatusSeries({ dataset: 'demo', from: '2026-12-03', to: '2026-12-04' })
    expect(res.data[0]?.counts).not.toBeNull()
    expect(res.data[1]?.counts).toBeNull()
    expect(res.availability).toBe('PARTIAL')
    const outside = await svc.getSubscriptionStatusDistribution({ dataset: 'demo', date: '2026-12-04', service: 'PREMIUM' })
    expect(outside.availability).toBe('UNAVAILABLE')
  })

  it('IMPORTED never returns detail-derived aggregates (no DEMO fallback)', async () => {
    const svc = makeService()
    await svc.importDailyMetrics([{ date: '2026-11-30', metricKey: 'premium_total', value: 5 }], { policy: 'keep' })
    const q = { dataset: 'imported', from: '2026-11-24', to: '2026-11-30' }
    expect((await svc.getChargeStatusSeries(q)).availability).toBe('UNAVAILABLE')
    expect((await svc.getSubscriptionEventSeries({ ...q, service: 'PREMIUM' })).availability).toBe('UNAVAILABLE')
    const dist = await svc.getSubscriptionStatusDistribution({ dataset: 'imported', date: '2026-11-30', service: 'PREMIUM' })
    expect(dist.availability).toBe('UNAVAILABLE')
  })
})
