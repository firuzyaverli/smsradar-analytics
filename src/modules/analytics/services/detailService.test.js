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

  it('subscriptions: total / noBalance / deleted come from the last-day snapshot; deleted = Deaktiv + Ləğv edilib', async () => {
    const s = (await svc.getSubscriptionSummary(MONTH)).data
    const snaps = ds.snapshotsOn(MONTH.to)
    const count = (...statuses) => snaps.filter((x) => statuses.includes(x.status)).length
    expect(s.total).toBe(snaps.length)
    expect(s.noBalance).toBe(count('NO_BALANCE'))
    expect(s.deleted).toBe(count('INACTIVE', 'CANCELLED'))
    expect(s.total).toBe((s.active ?? 0) + (s.noBalance ?? 0) + (s.deleted ?? 0) + count('PENDING', 'UNKNOWN'))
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
    expect(statuses.every((s) => s === 'ACTIVE' || s === 'NO_BALANCE')).toBe(true)
    expect(statuses).toHaveLength(card.active + card.noBalance)
  })

  it('subscriptions: every "Hamısı" card = the sum of the four service tabs', async () => {
    const all = (await svc.getSubscriptionSummary(MONTH)).data
    const tabs = await Promise.all(['VEHICLES', 'PREMIUM', 'EXAM', 'LICENSES'].map(async (service) => (await svc.getSubscriptionSummary({ ...MONTH, service })).data))
    for (const key of ['total', 'active', 'noBalance', 'deleted', 'created', 'deletions']) {
      expect(tabs.every((t) => t[key] > 0)).toBe(true)
      expect(tabs.reduce((n, t) => n + t[key], 0)).toBe(all[key])
    }
  })

  it.each(['PREMIUM', 'VEHICLES', 'EXAM', 'LICENSES'])(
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
      expect((start.deleted ?? 0) + (rest.deletions ?? 0) - restored).toBe(rest.deleted)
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

  it('a full phone number never matches (hidden digits are not guessed)', async () => {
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

  it('DEMO range outside the interval → UNAVAILABLE; partly outside → PARTIAL with null summaries', async () => {
    const outside = { dataset: 'demo', from: '2025-12-01', to: '2025-12-31' }
    expect((await svc.getUserRegistrations(outside)).availability).toBe('UNAVAILABLE')
    const partial = { dataset: 'demo', from: '2025-12-25', to: '2026-01-05' }
    const list = await svc.getUserRegistrations(partial)
    expect(list.availability).toBe('PARTIAL')
    expect(list.data.total).toBeGreaterThan(0)
    const summary = await svc.getUserSummary(partial)
    expect(summary.availability).toBe('PARTIAL')
    expect(summary.data.total).toBeNull()
    // Status view needs only the last day; the flow part of the summary stays null.
    expect((await svc.getSubscriptionStatuses(partial)).availability).toBe('SUCCESS')
    const subs = (await svc.getSubscriptionSummary(partial)).data
    expect(subs.active).not.toBeNull()
    expect(subs.activated).toBeNull()
    // Snapshot day outside DEMO → status view unavailable.
    expect((await svc.getSubscriptionStatuses({ dataset: 'demo', from: '2026-11-28', to: '2026-12-04' })).availability).toBe('UNAVAILABLE')
  })

  it('coverageOf', () => {
    expect(coverageOf('2026-01-01', '2026-12-03', CONFIG)).toBe('full')
    expect(coverageOf('2025-12-31', '2026-01-01', CONFIG)).toBe('partial')
    expect(coverageOf('2026-12-04', '2026-12-05', CONFIG)).toBe('none')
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
      // Log: Hamısı = Aktiv + Balans yoxdur subscriptions on the day
      const open = await everyone({ services: { [s]: 'OPEN' } })
      expect(open.rows.every((u) => u.services[s].some((x) => x === 'ACTIVE' || x === 'NO_BALANCE'))).toBe(true)
      const snaps = ds.snapshotsOn(MONTH.to).filter((x) => x.service === s && (x.status === 'ACTIVE' || x.status === 'NO_BALANCE'))
      expect(open.sums?.[s]).toBe(snaps.length)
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
