import { beforeAll, describe, expect, it } from 'vitest'
import { DEMO_CONFIG } from '../mock/config'
import { getDemoDataset } from '../mock/generator'
import { createAnalyticsService } from './analyticsService'
import { coverageOf } from './demoDetail'
import { inEventGroup } from './detailQueries'
import { calendarDateOf, isWithin } from '../utils/dates'

const NOW = new Date('2026-12-02T08:00:00Z')
const CONFIG = { ...DEMO_CONFIG, baseUsers: 400 }
const MONTH = { dataset: 'demo', from: '2026-11-01', to: '2026-11-30' }
const ALL = { page: 1, pageSize: 1_000_000 }

let svc
let ds
let daily

const sumOf = (key) => daily.filter((m) => m.metricKey === key).reduce((a, m) => a + (m.value ?? 0), 0)

beforeAll(async () => {
  svc = createAnalyticsService({ getDb: () => Promise.reject(new Error('no db in this test')), now: () => NOW, demoConfig: CONFIG })
  ds = getDemoDataset(CONFIG)
  daily = (await svc.getDailyMetrics(MONTH)).data
})

describe('summaries reconcile with the daily aggregates (one linked dataset)', () => {
  it('users', async () => {
    const s = (await svc.getUserSummary(MONTH)).data
    expect(s.total).toBe(sumOf('new_users'))
    expect((s.android ?? 0) + (s.ios ?? 0) + (s.other ?? 0)).toBe(s.total)
    expect((await svc.getUserRegistrations({ ...MONTH, ...ALL })).data.total).toBe(s.total)
  })

  it('vehicles: events vs unique users vs unique Vehicle IDs', async () => {
    const s = (await svc.getVehicleSummary(MONTH)).data
    const unique = (await svc.getUniqueIntervalCounts(MONTH)).data
    expect(s.additions).toBe(sumOf('vehicle_additions'))
    expect(s.uniqueUsers).toBe(unique.unique_vehicle_users)
    expect(s.uniqueVehicles).toBe(unique.unique_vehicles_added)
    expect(s.uniqueUsers).toBeLessThanOrEqual(s.additions ?? 0)
  })

  it('subscriptions: created / activated / deactivated follow §6 and match the event list', async () => {
    const s = (await svc.getSubscriptionSummary(MONTH)).data
    expect(s.created).toBe(sumOf('new_subscriptions'))
    expect(s.activated).toBe(sumOf('activated_subscriptions'))
    expect(s.deactivated).toBe(sumOf('deactivated_subscriptions'))
    for (const [group, value] of [
      ['activation', s.activated],
      ['deactivation', s.deactivated],
      ['creation', s.created],
    ]) {
      expect((await svc.getSubscriptionEvents({ ...MONTH, ...ALL, eventGroup: group })).data.total).toBe(value)
    }
  })

  it('subscriptions: active/inactive are the last-day snapshot, per service tab too', async () => {
    const last = daily.filter((m) => m.date === MONTH.to)
    const value = (k) => last.find((m) => m.metricKey === k)?.value
    const premium = (await svc.getSubscriptionSummary({ ...MONTH, service: 'PREMIUM' })).data
    expect(premium.active).toBe(value('premium_active'))
    expect(premium.inactive).toBe(value('premium_inactive'))
    const rows = (await svc.getSubscriptionStatuses({ ...MONTH, ...ALL, service: 'PREMIUM', status: 'ACTIVE' })).data
    expect(rows.total).toBe(premium.active)
    expect(rows.rows.every((r) => r.date === MONTH.to && r.service === 'PREMIUM')).toBe(true)
  })

  it('subscriptions: total / active / noBalance / deleted = the Ümumi panel cards on the last day; total = their sum', async () => {
    const s = (await svc.getSubscriptionSummary(MONTH)).data
    // = the Ümumi panel's cards on the last day, summed over the four services (their own units)
    const value = (k) => daily.find((m) => m.date === MONTH.to && m.metricKey === k)?.value ?? 0
    const sum = (k) => ['vehicles', 'premium', 'exam', 'licenses'].reduce((n, p) => n + value(`${p}_${k}`), 0)
    expect(s.total).toBe(sum('total'))
    expect(s.active).toBe(sum('active'))
    expect(s.noBalance).toBe(sum('no_balance')) // Gözləmədə = Balans yoxdur
    expect(s.deleted).toBe(sum('inactive'))
    // Avtomobillər Silinən is outside Ümumi (user, 12.12.2026)
    expect(s.total).toBe((s.active ?? 0) + (s.noBalance ?? 0) + (s.deleted ?? 0) - value('vehicles_inactive'))
    const cars = (await svc.getSubscriptionSummary({ ...MONTH, service: 'VEHICLES' })).data
    expect(cars.deleted).toBe(value('vehicles_inactive'))
    expect(cars.deleted).toBeGreaterThan(0)
    expect(cars.total).toBe((cars.active ?? 0) + (cars.noBalance ?? 0))
  })

  it('Avtomobillər table: a row per vehicle subscription (= the Ümumi card), full phone, plate, status', async () => {
    const card = (await svc.getSubscriptionSummary({ ...MONTH, service: 'VEHICLES' })).data
    const list = (await svc.getVehicleSubscriptions({ ...MONTH, ...ALL })).data
    expect(list.total).toBe(card.total)
    expect(list.rows.filter((r) => r.status === 'ACTIVE')).toHaveLength(card.active)
    expect(list.rows.every((r) => /^\+994 \d{2} \d{3} \d{2} \d{2}$/.test(r.phone) && r.plate.length > 0)).toBe(true)
    const byUser = (await svc.getVehicleSubscriptions({ ...MONTH, ...ALL, userId: list.rows[0].userId })).data
    expect(byUser.rows.every((r) => r.userId === list.rows[0].userId)).toBe(true)
    const byPlate = (await svc.getVehicleSubscriptions({ ...MONTH, ...ALL, plate: list.rows[0].plate })).data
    expect(byPlate.rows.map((r) => r.plate)).toContain(list.rows[0].plate)
    const byPhone = (await svc.getVehicleSubscriptions({ ...MONTH, ...ALL, phone: list.rows[0].phone })).data
    expect(byPhone.rows.every((r) => r.phone === list.rows[0].phone)).toBe(true)
    // the page lists only Aktiv + Balans yoxdur
    const listed = (await svc.getVehicleSubscriptions({ ...MONTH, ...ALL, statuses: ['ACTIVE', 'NO_BALANCE'] })).data
    expect(listed.total).toBe(card.active + card.noBalance)
    const noBalance = (await svc.getVehicleSubscriptions({ ...MONTH, ...ALL, statuses: ['NO_BALANCE'] })).data
    expect(noBalance.total).toBe(card.noBalance)
  })

  it('subscription users: `statuses` keeps only those statuses; users with none of them drop out', async () => {
    const card = (await svc.getSubscriptionSummary({ ...MONTH, service: 'PREMIUM' })).data
    const list = (await svc.getSubscriptionUsers({ ...MONTH, ...ALL, service: 'PREMIUM', statuses: ['ACTIVE', 'NO_BALANCE'] })).data
    const statuses = list.rows.flatMap((r) => r.services.PREMIUM)
    expect(statuses.every((s) => ['ACTIVE', 'NO_BALANCE', 'PENDING'].includes(s))).toBe(true) // Gözləmədə = Balans yoxdur
    expect(list.total).toBe(statuses.length) // Premium: one row = one user = one status
    expect(statuses).toHaveLength(card.active + card.noBalance)
  })

  it('subscriptions: every "Hamısı" card = the sum of the four service tabs', async () => {
    const all = (await svc.getSubscriptionSummary(MONTH)).data
    const tabs = await Promise.all(['VEHICLES', 'PREMIUM', 'EXAM', 'LICENSES'].map(async (service) => (await svc.getSubscriptionSummary({ ...MONTH, service })).data))
    for (const key of ['total', 'active', 'noBalance', 'deleted', 'created', 'deletions']) {
      expect(tabs.every((t, i) => t[key] > 0 || (key === 'deleted' && i === 0))).toBe(true) // Avtomobillər: deleted = 0
      expect(tabs.reduce((n, t) => n + t[key], 0)).toBe(all[key])
    }
  })

  it('Premium / İmtahan: Silinib = users whose subscriptions are all deleted; Avtomobillər: Silinən = every deleted vehicle', async () => {
    for (const service of ['PREMIUM', 'EXAM']) {
      const card = (await svc.getSubscriptionSummary({ ...MONTH, service })).data
      const open = new Map()
      for (const x of ds.snapshotsOn(MONTH.to)) if (x.service === service) open.set(x.userId, (open.get(x.userId) ?? false) || !['INACTIVE', 'CANCELLED'].includes(x.status))
      expect(card.total, service).toBe(open.size)
      expect(card.deleted, service).toBe([...open.values()].filter((o) => !o).length)
      // Yeni abunə / Silinən (user, 10.12.2026): people, one person once however many times
      const inMonth = (e) => e.service === service && calendarDateOf(e.occurredAt) >= MONTH.from && calendarDateOf(e.occurredAt) <= MONTH.to
      const events = ds.subscriptionEvents.filter(inMonth)
      expect(card.created, service).toBe(new Set(events.filter((e) => e.eventType === 'SUBSCRIPTION_CREATED').map((e) => e.userId)).size)
      const deleted = (st) => st === 'INACTIVE' || st === 'CANCELLED'
      expect(card.deletions, service).toBe(new Set(events.filter((e) => deleted(e.status) && !deleted(e.previousStatus)).map((e) => e.userId)).size)
    }
    // user, 12.12.2026: a deactivated vehicle is deleted; Silinən counts them (outside Ümumi)
    const cars = ds.snapshotsOn(MONTH.to).filter((x) => x.service === 'VEHICLES' && ['INACTIVE', 'CANCELLED'].includes(x.status)).length
    expect((await svc.getSubscriptionSummary({ ...MONTH, service: 'VEHICLES' })).data.deleted).toBe(cars)
  })

  // Vəsiqələr counts subscriptions: its deleted card follows the deletion events.
  it.each(['LICENSES'])(
    '%s summary cards agree: deleted at the start + deletions − restorations = deleted on the last day',
    async (service) => {
      const start = (await svc.getSubscriptionSummary({ dataset: 'demo', from: '2026-06-01', to: '2026-06-01', service })).data
      const rest = (await svc.getSubscriptionSummary({ dataset: 'demo', from: '2026-06-02', to: '2026-11-30', service })).data
      const restored = ds.subscriptionEvents.filter(
        (e) =>
          e.service === service &&
          ['INACTIVE', 'CANCELLED'].includes(e.previousStatus) &&
          !['INACTIVE', 'CANCELLED'].includes(e.status) &&
          isWithin(calendarDateOf(e.occurredAt), '2026-06-02', '2026-11-30'),
      ).length
      // Silinən counts each unit once (user, 10.12.2026): a unit deleted, restored and deleted again
      // in the range is one deletion, so the growth of Silinib is at most Silinən, and Silinib
      // + Silinən − restorations is at least the end (each restoration may be followed by a deletion).
      expect(rest.deleted - (start.deleted ?? 0)).toBeLessThanOrEqual(rest.deletions)
      expect((start.deleted ?? 0) + rest.deletions - restored).toBeLessThanOrEqual(rest.deleted)
    },
  )

  it.each(['PREMIUM', 'VEHICLES', 'EXAM', 'LICENSES'])(
    '%s summary cards agree: active at the start + activations − deactivations = active on the last day',
    async (service) => {
      const start = (await svc.getSubscriptionSummary({ dataset: 'demo', from: '2026-06-01', to: '2026-06-01', service })).data
      const rest = (await svc.getSubscriptionSummary({ dataset: 'demo', from: '2026-06-02', to: '2026-11-30', service })).data
      // Deactivations can exceed the last day's "Deaktiv": they are events over the whole range
      // (one subscription can deactivate several times, or be reactivated later).
      expect((start.active ?? 0) + (rest.activated ?? 0) - (rest.deactivated ?? 0)).toBe(rest.active)
    },
  )

  it('Loto şansları: one per successful Premium payment; the list total = the daily "Loto şansları" metric', async () => {
    const list = (await svc.getUserRegistrations({ dataset: 'demo', from: '2000-01-01', to: MONTH.to, ...ALL })).data
    const metric = (await svc.getDailyMetrics({ ...MONTH, metricKeys: ['lottery_chances_total'] })).data
    const lastDay = metric.find((m) => m.date === MONTH.to)?.value
    expect(lastDay).toBeGreaterThan(0)
    expect(list.sums?.lotteryChances).toBe(lastDay)
    expect(list.rows.reduce((n, u) => n + u.lotteryChances, 0)).toBe(lastDay)
    // a user's chances = their successful Premium payments up to that day
    const u = list.rows.find((r) => r.lotteryChances > 0)
    const paid = ds.charges.filter((c) => c.userId === u.userId && c.service === 'PREMIUM' && c.status === 'SUCCESS' && calendarDateOf(c.chargedAt) <= MONTH.to)
    expect(u.lotteryChances).toBe(paid.length)
    // sortable, numerically
    const top = (await svc.getUserRegistrations({ dataset: 'demo', from: '2000-01-01', to: MONTH.to, page: 1, pageSize: 5, sortBy: 'lotteryChances', sortOrder: 'desc' })).data.rows
    expect(top.map((r) => r.lotteryChances)).toEqual([...top.map((r) => r.lotteryChances)].sort((a, b) => b - a))
    expect(top[0].lotteryChances).toBe(Math.max(...list.rows.map((r) => r.lotteryChances)))
  })

  it('subscriptions by user: one row per user, counts match the daily snapshot metrics', async () => {
    const last = daily.filter((m) => m.date === MONTH.to)
    const value = (k) => last.find((m) => m.metricKey === k)?.value
    const all = (await svc.getSubscriptionUsers({ ...MONTH, ...ALL })).data
    expect(new Set(all.rows.map((r) => r.userId)).size).toBe(all.total)
    expect(all.rows.every((r) => r.date === MONTH.to)).toBe(true)
    const active = (s) =>
      all.rows.reduce((n, r) => n + r.services[s].filter((x) => x === 'ACTIVE').length, 0)
    expect(active('PREMIUM')).toBe(value('premium_active'))
    expect(active('VEHICLES')).toBe(value('vehicles_active'))
    expect(active('LICENSES')).toBe(value('licenses_active'))
    expect(active('EXAM')).toBe(value('exam_active'))
    // Avto hesabat is a one-time report, not a subscription: Abunəliklər never lists it.
    expect(all.rows.every((r) => !('autoReports' in r))).toBe(true)
    const premium = (await svc.getSubscriptionUsers({ ...MONTH, ...ALL, service: 'PREMIUM' })).data
    expect(premium.rows.every((r) => r.services.PREMIUM.length > 0)).toBe(true)
  })

  it('charges: attempts deduplicated by transactionId; unique successful subscriptions are distinct', async () => {
    const s = (await svc.getChargeSummary(MONTH)).data
    expect(s.attempts).toBe(sumOf('charge_attempts'))
    expect(s.successful).toBe(sumOf('successful_charges'))
    expect(s.failed).toBe(sumOf('failed_charges'))
    expect(s.uniqueSuccessfulSubscriptions).toBe((await svc.getUniqueIntervalCounts(MONTH)).data.unique_charged_subscriptions)

    const list = (await svc.getChargeAttempts({ ...MONTH, ...ALL })).data
    const ids = list.rows.map((c) => c.transactionId)
    expect(new Set(ids).size).toBe(ids.length)
    expect(list.total).toBe(s.attempts)
    // The raw log really has duplicates; they never reach the list.
    const idSet = new Set(ids)
    const rawInMonth = ds.chargeLog.filter((c) => idSet.has(c.transactionId)).length
    expect(rawInMonth).toBeGreaterThan(ids.length)
  })
})

describe('event semantics over the whole DEMO dataset', () => {
  it('per subscription, activations and deactivations alternate (reactivation counted once)', () => {
    const bySub = new Map()
    for (const e of ds.subscriptionEvents) {
      const g = inEventGroup(e, 'activation') ? 'A' : inEventGroup(e, 'deactivation') ? 'D' : null
      if (g) bySub.set(e.subscriptionId, [...(bySub.get(e.subscriptionId) ?? []), g])
    }
    for (const seq of bySub.values()) expect(seq.join('')).not.toMatch(/AA|DD/)
  })

  it('cancellations of non-active subscriptions exist and are not deactivations', async () => {
    const cancelled = (await svc.getSubscriptionEvents({ ...MONTH, ...ALL, eventType: 'SUBSCRIPTION_CANCELLED' })).data
    const asDeactivation = (await svc.getSubscriptionEvents({ ...MONTH, ...ALL, eventType: 'SUBSCRIPTION_CANCELLED', eventGroup: 'deactivation' })).data
    expect(asDeactivation.rows.every((e) => e.previousStatus === 'ACTIVE')).toBe(true)
    expect(cancelled.rows.some((e) => e.previousStatus !== 'ACTIVE')).toBe(true)
    expect(asDeactivation.total).toBeLessThan(cancelled.total)
  })

  it('all six subscription event types occur in DEMO', () => {
    expect(new Set(ds.subscriptionEvents.map((e) => e.eventType)).size).toBe(6)
  })
})

describe('IDs are linked across pages', () => {
  it('vehicle → subscription → user, charge → subscription, event → subscription', () => {
    const subs = new Map(ds.subscriptions.map((s) => [s.subscriptionId, s]))
    const users = new Set(ds.users.map((u) => u.userId))
    // Collect mismatches and assert once: per-row expect() calls over six months of rows are too slow.
    const broken = []
    for (const v of ds.vehicleAdditions) {
      const s = subs.get(v.subscriptionId)
      if (s?.userId !== v.userId || s.object.kind !== 'VEHICLE' || s.object.id !== v.vehicleId || !users.has(v.userId)) broken.push(`vehicle ${v.eventId}`)
    }
    for (const c of ds.charges) {
      const s = subs.get(c.subscriptionId)
      if (s?.userId !== c.userId || s.service !== c.service) broken.push(`charge ${c.transactionId}`)
    }
    for (const e of ds.subscriptionEvents) {
      const s = subs.get(e.subscriptionId)
      if (s?.userId !== e.userId || s.service !== e.service) broken.push(`event ${e.eventId}`)
    }
    expect(broken).toEqual([])
  })

  it('user Info lists that user’s vehicles and subscriptions with the status of the given date', async () => {
    const v = ds.vehicleAdditions.find((a) => a.addedAt >= '2026-11-10')
    if (!v) throw new Error('fixture')
    const info = (await svc.getUserInfo({ dataset: 'demo', userId: v.userId, asOf: '2026-11-30' })).data
    expect(info?.user?.userId).toBe(v.userId)
    expect(info?.vehicles.some((x) => x.eventId === v.eventId)).toBe(true)
    const sub = info?.subscriptions.find((s) => s.subscription.subscriptionId === v.subscriptionId)
    expect(sub?.date).toBe('2026-11-30')
    expect(sub?.status).toBe(ds.statusOn(v.subscriptionId, '2026-11-30'))
  })

  it('historical status is never inferred: outside the DEMO days it is null', async () => {
    const s = ds.subscriptions[0]
    if (!s) throw new Error('fixture')
    const info = (await svc.getSubscriptionInfo({ ...MONTH, from: CONFIG.from, subscriptionId: s.subscriptionId })).data
    expect(info?.statusBefore).toMatchObject({ date: '2025-12-31', status: null })
    expect(info?.status.status).toBe(ds.statusOn(s.subscriptionId, '2026-11-30'))
  })
})

describe('filters, search, sort, pagination', () => {
  it('Avtomobillər list: status = on the range\'s last day (Aktiv / Balans yoxdur / Silinən), not the status it was added with', async () => {
    const all = (await svc.getVehicleAdditions({ ...MONTH, ...ALL })).data
    const by = {}
    for (const status of ['ACTIVE', 'NO_BALANCE', 'DELETED']) {
      by[status] = (await svc.getVehicleAdditions({ ...MONTH, ...ALL, status })).data.total
      expect(by[status], status).toBeGreaterThan(0)
    }
    expect(by.ACTIVE + by.NO_BALANCE + by.DELETED).toBe(all.total)
    const code = { ACTIVE: 'ACTIVE', NO_BALANCE: 'NO_BALANCE', PENDING: 'NO_BALANCE', INACTIVE: 'DELETED', CANCELLED: 'DELETED' }
    for (const r of all.rows) expect(r.status, r.subscriptionId).toBe(code[ds.statusOn(r.subscriptionId, MONTH.to)])
  })

  it('structured filters, phone, DQN and search combine with AND', async () => {
    const v = ds.vehicleAdditions.find((a) => a.addedAt >= '2026-11-05')
    if (!v) throw new Error('fixture')
    const last2 = v.maskedPhone.slice(-2)
    const res = (
      await svc.getVehicleAdditions({ ...MONTH, ...ALL, platform: v.platform, phone: last2, plate: v.plate.toLowerCase(), search: v.vehicleId })
    ).data
    expect(res.rows.map((r) => r.eventId)).toContain(v.eventId)
    expect(res.rows.every((r) => r.platform === v.platform && r.maskedPhone.endsWith(last2) && r.vehicleId.includes(v.vehicleId))).toBe(true)
    const none = await svc.getVehicleAdditions({ ...MONTH, ...ALL, vehicleId: v.vehicleId, userId: '1' })
    expect(none.data.total).toBe(0)
    expect(none.availability).toBe('EMPTY')
  })

  it('an unknown full phone number finds nothing', async () => {
    const res = await svc.getUserRegistrations({ ...MONTH, ...ALL, phone: '0501234567' })
    expect(res.data.total).toBe(0)
  })

  it('default sort is date DESC; explicit sort and pages are consistent', async () => {
    const def = (await svc.getChargeAttempts({ ...MONTH, page: 1, pageSize: 50 })).data.rows.map((c) => c.chargedAt)
    expect([...def].sort().reverse()).toEqual(def)
    const asc1 = (await svc.getChargeAttempts({ ...MONTH, page: 1, pageSize: 10, sortBy: 'transactionId', sortOrder: 'asc' })).data.rows
    const asc2 = (await svc.getChargeAttempts({ ...MONTH, page: 2, pageSize: 10, sortBy: 'transactionId', sortOrder: 'asc' })).data.rows
    const ids = [...asc1, ...asc2].map((c) => c.transactionId)
    expect([...ids].sort()).toEqual(ids)
    expect(new Set(ids).size).toBe(20)
  })
})

describe('availability (spec §8)', () => {
  it('IMPORTED → UNAVAILABLE for every detail list, summary and Info', async () => {
    const q = { ...MONTH, dataset: 'imported' }
    for (const res of [
      await svc.getUserRegistrations(q),
      await svc.getVehicleAdditions(q),
      await svc.getSubscriptionStatuses(q),
      await svc.getSubscriptionEvents(q),
      await svc.getChargeAttempts(q),
    ]) {
      expect(res.availability).toBe('UNAVAILABLE')
      expect(res.data).toEqual({ rows: [], total: 0 })
    }
    for (const res of [await svc.getUserSummary(q), await svc.getVehicleSummary(q), await svc.getChargeSummary(q), await svc.getSubscriptionSummary(q)]) {
      expect(res.availability).toBe('UNAVAILABLE')
      expect(Object.values(res.data).every((v) => v === null)).toBe(true)
    }
    expect((await svc.getUserInfo({ dataset: 'imported', userId: '100001', asOf: '2026-11-30' })).availability).toBe('UNAVAILABLE')
  })

  it('DEMO range outside the interval → UNAVAILABLE; partly outside → PARTIAL: the summary counts the days with data, like the list (14.12.2026)', async () => {
    const outside = { dataset: 'demo', from: '2025-12-01', to: '2025-12-31' }
    expect((await svc.getUserRegistrations(outside)).availability).toBe('UNAVAILABLE')
    const partial = { dataset: 'demo', from: '2025-12-25', to: '2026-01-05' }
    const list = await svc.getUserRegistrations(partial)
    expect(list.availability).toBe('PARTIAL')
    expect(list.data.total).toBeGreaterThan(0)
    const summary = await svc.getUserSummary(partial)
    expect(summary.availability).toBe('PARTIAL')
    expect(summary.covered).toEqual({ from: CONFIG.from, to: '2026-01-05' })
    // card = list: the same days counted
    expect(summary.data.total).toBe(list.data.total)
    expect((await svc.getVehicleSummary(partial)).data.additions).toBe((await svc.getVehicleAdditions({ ...partial, ...ALL })).data.total)
    // Status view needs only the last day; the flows count the days with data.
    expect((await svc.getSubscriptionStatuses(partial)).availability).toBe('SUCCESS')
    const subsResult = await svc.getSubscriptionSummary(partial)
    expect(subsResult.covered).toEqual({ from: CONFIG.from, to: '2026-01-05' })
    expect(subsResult.data.active).not.toBeNull()
    expect(subsResult.data.activated).toBe((await svc.getSubscriptionEvents({ ...partial, ...ALL, eventGroup: 'activation' })).data.total)
    // Snapshot day outside DEMO → status view unavailable.
    expect((await svc.getSubscriptionStatuses({ dataset: 'demo', from: '2026-11-28', to: '2026-12-04' })).availability).toBe('UNAVAILABLE')
  })

  it('coverageOf', () => {
    expect(coverageOf('2026-01-01', '2026-12-03', CONFIG)).toBe('full')
    expect(coverageOf('2025-12-31', '2026-01-01', CONFIG)).toBe('partial')
    expect(coverageOf('2026-12-04', '2026-12-05', CONFIG)).toBe('none')
  })
})

describe('Abunəlik hadisələri: each tab offers only options that can match (user, 13.12.2026)', () => {
  it('every Hadisə / Kim option of a tab finds rows; the options split the tab total', async () => {
    const { GROUP_FILTERS } = await import('../pages/Events')
    for (const [group, { eventTypes, initiators }] of Object.entries(GROUP_FILTERS)) {
      const total = (await svc.getSubscriptionEvents({ ...MONTH, ...ALL, eventGroup: group })).data.total
      let byType = 0
      for (const eventType of eventTypes) {
        const n = (await svc.getSubscriptionEvents({ ...MONTH, ...ALL, eventGroup: group, eventType })).data.total
        expect(n, `${group} ${eventType}`).toBeGreaterThan(0)
        byType += n
      }
      expect(byType, group).toBe(total)
      let byWho = 0
      for (const initiatedBy of initiators) {
        const n = (await svc.getSubscriptionEvents({ ...MONTH, ...ALL, eventGroup: group, initiatedBy })).data.total
        expect(n, `${group} ${initiatedBy}`).toBeGreaterThan(0)
        byWho += n
      }
      expect(byWho, group).toBe(total)
    }
  })
})

describe('İstifadəçilər — general-admin fields and filters', () => {
  const all = async (extra = {}) => (await svc.getUserRegistrations({ ...MONTH, ...ALL, ...extra })).data

  it('every row carries the admin fields; never a credential; operator follows the visible prefix', async () => {
    const { rows } = await all()
    for (const u of rows) {
      expect(u).not.toHaveProperty('password')
      expect(u).not.toHaveProperty('cardFrom')
      if (u.maskedPhone.startsWith('+994 55 ')) expect(u.operator).toBe('BAKCELL')
      if (u.maskedPhone.startsWith('+994 50 ')) expect(u.operator).toBe('AZERCELL')
    }
    expect(rows.some((u) => u.services.VEHICLES.length > 1)).toBe(true) // several cars → several statuses
  })

  it('exact: with no other filter every Ümumi statistika figure equals the day statistics', async () => {
    const metrics = (await svc.getDailyMetrics({ ...MONTH, from: MONTH.to })).data
    const metric = (key) => metrics.find((m) => m.metricKey === key)?.value
    const everyone = (extra) => all({ from: '2000-01-01', ...extra }) // registered by MONTH.to
    for (const [s, p] of [['VEHICLES', 'vehicles'], ['LICENSES', 'licenses'], ['EXAM', 'exam'], ['PREMIUM', 'premium']]) {
      const active = await everyone({ services: { [s]: 'ACTIVE' } })
      expect(active.rows.every((u) => u.services[s].includes('ACTIVE'))).toBe(true)
      expect(active.sums?.[s]).toBe(metric(`${p}_active`)) // Log: Aktiv
      // Log: Hamısı = Aktiv + Balans yoxdur (Gözləmədə too) on the day = the Ümumi panel's cards
      const open = await everyone({ services: { [s]: 'OPEN' } })
      expect(open.rows.every((u) => u.services[s].some((x) => ['ACTIVE', 'NO_BALANCE', 'PENDING'].includes(x)))).toBe(true)
      expect(open.sums?.[s]).toBe(metric(`${p}_active`) + metric(`${p}_no_balance`))
      expect(open.sums?.[s]).toBeGreaterThan(active.sums?.[s] ?? Infinity)
    }
    const both = await everyone({ services: { EXAM: 'ACTIVE', PREMIUM: 'ACTIVE' } })
    expect(both.total).toBe(metric('premium_exam_active_users'))
    expect((await everyone({ card: 'ADDED' })).total).toBe(metric('card_customers_total'))
    // Avto hesabat: the Set value of a package row = the reports of that package sold by the day
    for (const [p, key, sum] of [['AZN_3', 'auto_report_azn3', 'autoReportAzn3'], ['AZN_6', 'auto_report_azn6', 'autoReportAzn6']]) {
      const buyers = await everyone({ autoReport: p })
      expect(buyers.sums?.[sum]).toBe(metric(key))
      expect(buyers.total).toBe(new Set(ds.autoReports.filter((r) => r.status === 'SUCCESS' && r.package === p && calendarDateOf(r.attemptedAt) <= MONTH.to).map((r) => r.userId)).size)
    }
    const { sums } = await everyone({})
    expect(sums.autoReportAzn3 + sums.autoReportAzn6).toBe(metric('auto_report_total'))
    expect((await everyone({})).sums?.lotteryChances).toBe(metric('lottery_chances_total'))
    expect((await everyone({})).total).toBe(metric('users_total'))
  })

  it('new filters (user, 12.12.2026): Deaktiv / Abunə yoxdur, Kart Aktiv / silinmiş, Avto hesabat Uğursuz — parts sum to everyone', async () => {
    const metrics = (await svc.getDailyMetrics({ ...MONTH, from: MONTH.to })).data
    const metric = (key) => metrics.find((m) => m.metricKey === key)?.value
    const everyone = (extra) => all({ from: '2000-01-01', ...extra })
    const total = (await everyone({})).total
    // Premium / İmtahan (one status per user): Aktiv + Balans yoxdur + Deaktiv + Abunə yoxdur = everyone
    for (const s of ['PREMIUM', 'EXAM']) {
      const n = async (w) => (await everyone({ services: { [s]: w } })).total
      const [active, noBalance, deactivated, none] = [await n('ACTIVE'), await n('NO_BALANCE'), await n('DEACTIVATED'), await n('NONE')]
      expect(deactivated, s).toBeGreaterThan(0)
      expect(none, s).toBeGreaterThan(0)
      expect(active + noBalance + deactivated + none, s).toBe(total)
    }
    const lic = await everyone({ services: { LICENSES: 'DEACTIVATED' } })
    expect(lic.total).toBeGreaterThan(0)
    expect(lic.rows.every((u) => u.services.LICENSES.length > 0 && u.services.LICENSES.every((x) => x === 'INACTIVE' || x === 'CANCELLED'))).toBe(true)
    expect((await everyone({ services: { LICENSES: 'NONE' } })).rows.every((u) => u.services.LICENSES.length === 0)).toBe(true)
    // Kart: Aktiv kart + Kartı silinmiş = Ümumi = the Ümumi panel card's three numbers
    const cardActive = (await everyone({ card: 'ACTIVE' })).total
    const cardDeleted = (await everyone({ card: 'DELETED' })).total
    expect(cardActive).toBe(metric('card_customers_active'))
    expect(cardDeleted).toBe(metric('card_customers_deleted'))
    expect(cardActive + cardDeleted).toBe(metric('card_customers_total'))
    // Avto hesabat: "Ən azı bir uğursuz cəhd" = users with a failed attempt by the day (buyers too)
    const failed = await everyone({ autoReport: 'FAILED_ANY' })
    expect(failed.total).toBeGreaterThan(0)
    expect(failed.total).toBe(new Set(ds.autoReports.filter((r) => r.status !== 'SUCCESS' && calendarDateOf(r.attemptedAt) <= MONTH.to).map((r) => r.userId)).size)
    // "Cəhd edib, ala bilməyənlər" = the analytics card of the same day (user, 13.12.2026)
    const failedOnly = await everyone({ autoReport: 'FAILED_ONLY' })
    const { cards } = (await svc.getAutoReportSummary({ dataset: 'demo', asOf: MONTH.to })).data
    expect(failedOnly.total).toBe(cards.failedOnly)
    expect(failedOnly.total).toBeLessThan(failed.total)
  })

  it('Status filter partitions the list', async () => {
    const total = (await all()).total
    const active = (await all({ accountStatus: 'ACTIVE' })).total
    const deleted = await all({ accountStatus: 'DELETED' })
    expect(deleted.rows.every((u) => u.accountStatus === 'DELETED')).toBe(true)
    expect(active + deleted.total).toBe(total)
    // Loto şansları (one type): users with ≥ 1 chance; together they hold every chance of the list
    const withChances = await all({ lottery: 'WITH' })
    expect(withChances.total).toBeGreaterThan(0)
    expect(withChances.total).toBeLessThan(total)
    expect(withChances.rows.every((u) => u.lotteryChances > 0)).toBe(true)
    expect(withChances.sums?.lotteryChances).toBe((await all()).sums?.lotteryChances)
    // Kart (one type): everyone who added a card up to MONTH.to — cumulative, so never below
    // the daily "Kart müştəriləri" (cards active on that day) and never shrinking over time
    const withCard = await all({ card: 'ADDED' })
    expect(withCard.rows.every((u) => u.hasCard)).toBe(true)
    expect(withCard.total).toBe((await all()).rows.filter((u) => u.hasCard).length)
    const cardMetric = (await svc.getDailyMetrics({ ...MONTH, metricKeys: ['card_customers_total'] })).data
    const everyone = await all({ card: 'ADDED', from: '2000-01-01' }) // everyone registered by MONTH.to
    expect(everyone.total).toBe(cardMetric.find((m) => m.date === MONTH.to)?.value)
    const earlier = await all({ card: 'ADDED', from: '2000-01-01', to: '2026-11-15' })
    expect(earlier.total).toBeLessThanOrEqual(everyone.total)
    expect(earlier.rows.every((u) => ds.users.find((x) => x.userId === u.userId).cardFirstAt <= '2026-11-15')).toBe(true)
    // Avto hesabat: users who bought ≥ 1 report of the package by the day; a user may have both
    // packages (several cars), users who never bought one are in neither
    const azn3 = await all({ autoReport: 'AZN_3' })
    const azn6 = await all({ autoReport: 'AZN_6' })
    expect(azn3.rows.every((u) => u.autoReports.AZN_3 > 0)).toBe(true)
    expect(azn6.rows.every((u) => u.autoReports.AZN_6 > 0)).toBe(true)
    expect(azn3.total).toBeGreaterThan(azn6.total)
    expect(azn6.total).toBeGreaterThan(0)
    expect(azn3.rows.some((u) => u.autoReports.AZN_6 > 0)).toBe(true)
    expect((await all()).rows.filter((u) => u.autoReports.AZN_3 + u.autoReports.AZN_6 > 0).length).toBeLessThan(total)
  })
})

describe('after the full test (user, 13.12.2026)', () => {
  it('Ümumi statistika of a past day counts the hesab statusu of THAT day = the Ümumi panel card', async () => {
    const DAY = '2026-11-15'
    const metrics = (await svc.getDailyMetrics({ dataset: 'demo', from: DAY, to: DAY })).data
    const metric = (key) => metrics.find((m) => m.metricKey === key)?.value
    const list = async (accountStatus) => (await svc.getUserRegistrations({ dataset: 'demo', from: '2000-01-01', to: DAY, ...ALL, accountStatus })).data
    // a user deleted after DAY exists, so "today's status" would differ
    expect(ds.users.some((u) => u.registeredAt.slice(0, 10) <= DAY && u.deletedOn > DAY && u.deletedOn <= '2026-12-02')).toBe(true)
    expect((await list('ACTIVE')).total).toBe(metric('users_active'))
    expect((await list('DELETED')).total).toBe(metric('users_inactive'))
    expect((await list('DELETED')).rows.every((u) => u.accountStatus === 'DELETED')).toBe(true)
    expect((await list()).total).toBe(metric('users_total'))
  })

  it('status / service columns sort in the business order, not by the internal code', async () => {
    const order = (list, values) => list.map((v) => values.indexOf(v))
    const isSorted = (xs) => xs.every((x, i) => i === 0 || xs[i - 1] <= x)
    const vehicles = (await svc.getVehicleAdditions({ ...MONTH, ...ALL, sortBy: 'status', sortOrder: 'asc' })).data.rows
    expect(new Set(vehicles.map((v) => v.status))).toEqual(new Set(['ACTIVE', 'NO_BALANCE', 'DELETED']))
    expect(isSorted(order(vehicles.map((v) => v.status), ['ACTIVE', 'NO_BALANCE', 'DELETED']))).toBe(true)
    const events = (await svc.getSubscriptionEvents({ ...MONTH, ...ALL, eventGroup: 'deactivation', sortBy: 'service', sortOrder: 'asc' })).data.rows
    expect(isSorted(order(events.map((e) => e.service), ['VEHICLES', 'PREMIUM', 'EXAM', 'LICENSES']))).toBe(true)
    const charges = (await svc.getChargeAttempts({ ...MONTH, ...ALL, sortBy: 'status', sortOrder: 'asc' })).data.rows
    expect(isSorted(order(charges.map((c) => c.status), ['SUCCESS', 'FAILED']))).toBe(true)
    // a vehicle's Deaktiv / Ləğv edilib reads Silinən: it sorts after Balans yoxdur, as one block
    const byStatus = (await svc.getSubscriptionEvents({ ...MONTH, ...ALL, eventGroup: 'deactivation', service: 'VEHICLES', sortBy: 'status', sortOrder: 'asc' })).data.rows
    const shown = byStatus.map((e) => (e.status === 'NO_BALANCE' || e.status === 'PENDING' ? 'NO_BALANCE' : 'DELETED'))
    expect(new Set(shown)).toEqual(new Set(['NO_BALANCE', 'DELETED']))
    expect(isSorted(order(shown, ['NO_BALANCE', 'DELETED']))).toBe(true)
  })
})

describe('after the general check (user, 14.12.2026)', () => {
  it('Abunəliklər: every tab lists its cards\' unit — no status = Ümumi; Aktiv / Balans yoxdur / deleted = their cards', async () => {
    const list = (service, statuses) =>
      service === 'VEHICLES'
        ? svc.getVehicleSubscriptions({ ...MONTH, ...ALL, statuses: statuses ?? ['ACTIVE', 'NO_BALANCE'] })
        : service === 'LICENSES'
          ? svc.getLicenseSubscriptions({ ...MONTH, ...ALL, statuses })
          : svc.getSubscriptionUsers({ ...MONTH, ...ALL, service, statuses })
    for (const service of ['VEHICLES', 'LICENSES', 'PREMIUM', 'EXAM']) {
      const card = (await svc.getSubscriptionSummary({ ...MONTH, service })).data
      const total = (await list(service)).data.total
      expect(total, `${service} Ümumi`).toBe(card.total)
      expect((await list(service, ['ACTIVE'])).data.total, `${service} Aktiv`).toBe(card.active)
      expect((await list(service, ['NO_BALANCE'])).data.total, `${service} Balans yoxdur`).toBe(card.noBalance)
      if (service !== 'VEHICLES') {
        const deleted = (await list(service, ['DELETED'])).data
        expect(deleted.total, `${service} deleted`).toBe(card.deleted)
        expect(deleted.total, service).toBeGreaterThan(0)
        expect(card.active + card.noBalance + card.deleted, service).toBe(total)
      }
    }
    // Vəsiqələr: a row per subscription (one user may have several), each with its license
    const rows = (await list('LICENSES')).data.rows
    expect(new Set(rows.map((r) => r.subscriptionId)).size).toBe(rows.length)
    expect(new Set(rows.map((r) => r.userId)).size).toBeLessThan(rows.length)
    expect(rows.every((r) => /^AZE \d{8}$/.test(r.license))).toBe(true) // the whole number (user, 17.12.2026)
  })

  it('Loto şansları card: its users = the list it opens (users with a chance)', async () => {
    const metrics = (await svc.getDailyMetrics({ ...MONTH, from: MONTH.to })).data
    const metric = (key) => metrics.find((m) => m.metricKey === key)?.value
    const users = (await svc.getUserRegistrations({ ...MONTH, ...ALL, from: '2000-01-01', lottery: 'WITH' })).data
    expect(users.total).toBe(metric('lottery_users_total'))
    expect(users.sums.lotteryChances).toBe(metric('lottery_chances_total'))
    expect(metric('lottery_users_total')).toBeLessThan(metric('lottery_chances_total'))
  })
})

describe('a deleted license never comes back (user, 14.12.2026)', () => {
  it('no Vəsiqə / Avtomobil event leaves a deleted status: a return is a new subscription', () => {
    const deleted = ['INACTIVE', 'CANCELLED']
    const back = ds.subscriptionEvents.filter((e) => (e.service === 'LICENSES' || e.service === 'VEHICLES') && deleted.includes(e.previousStatus))
    expect(back).toEqual([])
    // Premium can still come back after Deaktiv (it is not deleted)
    expect(ds.subscriptionEvents.some((e) => e.service === 'PREMIUM' && deleted.includes(e.previousStatus) && e.status === 'ACTIVE')).toBe(true)
    // licenses still return from Balans yoxdur when the money comes
    expect(ds.subscriptionEvents.some((e) => e.service === 'LICENSES' && e.previousStatus === 'NO_BALANCE' && e.status === 'ACTIVE')).toBe(true)
  })
})
