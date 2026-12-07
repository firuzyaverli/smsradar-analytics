import { describe, expect, it } from 'vitest'
import { DEMO_CONFIG } from '../mock/config'
import { openAnalyticsDb } from '../storage/db'
import { createAnalyticsService } from './analyticsService'

const NOW = new Date('2026-12-02T08:00:00Z')
let n = 0
const makeService = () => {
  const db = openAnalyticsDb(`svc-db-${++n}-${Math.random()}`)
  return createAnalyticsService({ getDb: () => db, now: () => NOW, demoConfig: { ...DEMO_CONFIG, baseUsers: 300 } })
}

describe('dataset isolation', () => {
  it('empty IMPORTED returns no data and never falls back to DEMO', async () => {
    const svc = makeService()
    const res = await svc.getDailyMetrics({ dataset: 'imported', from: '2026-11-24', to: '2026-11-30' })
    expect(res.availability).toBe('UNAVAILABLE')
    expect(res.data).toEqual([])
    expect(await svc.getDatasetBounds('imported')).toBeNull()
  })

  it('IMPORTED has no detail rows (no synthetic users/charges from aggregates)', async () => {
    const svc = makeService()
    await svc.importDailyMetrics([{ date: '2026-11-01', metricKey: 'vehicles_total', value: 10 }], { policy: 'keep' })
    const q = { dataset: 'imported', from: '2026-11-01', to: '2026-11-30' }
    for (const res of [
      await svc.getUserRegistrations(q),
      await svc.getVehicleAdditions(q),
      await svc.getSubscriptionEvents(q),
      await svc.getChargeAttempts(q),
      await svc.getSubscriptionStatuses(q),
    ]) {
      expect(res.availability).toBe('UNAVAILABLE')
      expect(res.data.total).toBe(0)
    }
  })

  it('imports do not change DEMO, and DEMO values never appear in IMPORTED', async () => {
    const svc = makeService()
    const before = await svc.getDailyMetrics({ dataset: 'demo', from: '2026-11-01', to: '2026-11-01' })
    await svc.importDailyMetrics([{ date: '2026-11-01', metricKey: 'vehicles_total', value: 1352491 }], { policy: 'replace' })
    const after = await svc.getDailyMetrics({ dataset: 'demo', from: '2026-11-01', to: '2026-11-01' })
    expect(after.data).toEqual(before.data)
    expect(after.data.every((m) => m.datasetId === 'demo' && m.source === 'MOCK')).toBe(true)

    const imported = await svc.getDailyMetrics({ dataset: 'imported', from: '2026-11-01', to: '2026-11-01' })
    expect(imported.data).toHaveLength(1)
    expect(imported.data[0]).toMatchObject({ datasetId: 'imported', source: 'EXCEL_IMPORT', value: 1352491 })
  })

  it('reports PARTIAL for a range where only some days have data', async () => {
    const svc = makeService()
    await svc.importDailyMetrics([{ date: '2026-11-02', metricKey: 'exam_total', value: 0 }], { policy: 'keep' })
    const res = await svc.getDailyMetrics({ dataset: 'imported', from: '2026-11-01', to: '2026-11-03' })
    expect(res.availability).toBe('PARTIAL')
  })

  it('DEMO details are paginated, newest first, and linked', async () => {
    const svc = makeService()
    const res = await svc.getChargeAttempts({ dataset: 'demo', from: '2026-11-01', to: '2026-11-30', page: 2, pageSize: 10 })
    expect(res.availability).toBe('SUCCESS')
    expect(res.data.rows).toHaveLength(10)
    expect(res.data.total).toBeGreaterThan(10)
    const dates = res.data.rows.map((r) => r.chargedAt)
    expect([...dates].sort().reverse()).toEqual(dates)
    expect(res.generatedAt).not.toBeNull()
    expect(res.fetchedAt).toBe(NOW.toISOString())
  })
})
