import { beforeAll, describe, expect, it, vi } from 'vitest'
import { METRICS } from '../registry/metrics'
import { aggregateUniqueFromIds } from '../utils/aggregation'
import { calendarDateOf, eachDay, isWithin } from '../utils/dates'
import { DEMO_CONFIG } from './config'
import { CHARGE_AMOUNTS, dedupeCharges, PERIOD_DAYS, generateDemoDataset, getDemoDataset, isActivation, isDeactivation } from './generator'

// Generator properties are checked on one month; the full DEMO interval (01.06–03.12) is generated once below.
const SMALL = { ...DEMO_CONFIG, from: '2026-11-01', to: '2026-11-30', referenceDate: '2026-11-30', baseUsers: 600 }

function fingerprint(ds) {
  return JSON.stringify({
    users: ds.users.map((u) => [u.userId, u.maskedPhone, u.platform, u.registeredAt]),
    events: ds.subscriptionEvents.map((e) => [e.eventId, e.subscriptionId, e.eventType, e.occurredAt]),
    charges: ds.chargeLog.map((c) => [c.transactionId, c.status, c.chargedAt]),
    metrics: ds.dailyMetrics.map((m) => [m.date, m.metricKey, m.value]),
  })
}

let ds
beforeAll(() => {
  ds = generateDemoDataset(SMALL)
})

describe('deterministic mock generator', () => {
  it('same seed + interval + version → identical data', () => {
    expect(fingerprint(generateDemoDataset(SMALL))).toBe(fingerprint(ds))
  })

  it('a different seed → different data', () => {
    expect(fingerprint(generateDemoDataset({ ...SMALL, seed: 1 }))).not.toBe(fingerprint(ds))
  })

  it('does not depend on the system clock', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2031-05-05T10:00:00Z'))
    try {
      const other = generateDemoDataset(SMALL)
      expect(fingerprint(other)).toBe(fingerprint(ds))
      expect(other.generatedAt).toBe(ds.generatedAt)
    } finally {
      vi.useRealTimers()
    }
  })

  it('refresh never regenerates: the memoized dataset is the same object', () => {
    expect(getDemoDataset(SMALL)).toBe(getDemoDataset(SMALL))
  })

  it('produces a daily value for every metric and every day of the interval', () => {
    const days = eachDay(SMALL.from, SMALL.to)
    expect(ds.dailyMetrics).toHaveLength(days.length * METRICS.length)
    expect(ds.dailyMetrics.every((m) => m.value !== null && m.source === 'MOCK' && m.datasetId === 'demo')).toBe(true)
  })
})

describe('one open Premium / İmtahan subscription per user', () => {
  it.each(['PREMIUM', 'EXAM'])('%s: on every day a user has at most one non-deleted subscription', (service) => {
    for (const date of eachDay(SMALL.from, SMALL.to)) {
      const open = new Map()
      for (const s of ds.snapshotsOn(date)) {
        if (s.service !== service || s.status === 'INACTIVE' || s.status === 'CANCELLED') continue
        open.set(s.userId, (open.get(s.userId) ?? 0) + 1)
      }
      expect(Math.max(0, ...open.values())).toBeLessThanOrEqual(1)
    }
  })
})

describe('IDs, formats and relations', () => {
  it('uses the agreed ID formats and masked synthetic phones', () => {
    expect(ds.subscriptionEvents.every((e) => /^EVT-\d{8}-\d{6}$/.test(e.eventId))).toBe(true)
    expect(ds.chargeLog.every((c) => /^CHG-\d{8}-\d{6}$/.test(c.transactionId))).toBe(true)
    expect(ds.users.every((u) => /^\+994 \d{2} \*\*\* \*\* \d{2}$/.test(u.maskedPhone))).toBe(true)
    const eventIds = [...ds.subscriptionEvents.map((e) => e.eventId), ...ds.vehicleAdditions.map((v) => v.eventId)]
    expect(new Set(eventIds).size).toBe(eventIds.length)
  })

  it('every detail row references existing entities (no orphan IDs)', () => {
    const users = new Set(ds.users.map((u) => u.userId))
    const subs = new Map(ds.subscriptions.map((s) => [s.subscriptionId, s]))
    for (const e of ds.subscriptionEvents) {
      expect(subs.get(e.subscriptionId)?.userId).toBe(e.userId)
      expect(users.has(e.userId)).toBe(true)
    }
    for (const v of ds.vehicleAdditions) {
      const sub = subs.get(v.subscriptionId)
      expect(sub?.service).toBe('VEHICLES')
      expect(sub?.object.id).toBe(v.vehicleId)
      expect(sub?.userId).toBe(v.userId)
    }
    for (const c of ds.charges) expect(subs.get(c.subscriptionId)?.userId).toBe(c.userId)
  })

  it('events never happen before the user registered or the subscription was created', () => {
    const userReg = new Map(ds.users.map((u) => [u.userId, u.registeredAt]))
    const created = new Map(ds.subscriptions.map((s) => [s.subscriptionId, s.createdAt]))
    for (const e of ds.subscriptionEvents) {
      expect(e.occurredAt >= (created.get(e.subscriptionId) ?? '')).toBe(true)
      expect(e.occurredAt >= (userReg.get(e.userId) ?? '')).toBe(true)
    }
  })
})

describe('subscription event semantics', () => {
  const bySub = () => {
    const m = new Map()
    for (const e of ds.subscriptionEvents) m.set(e.subscriptionId, [...(m.get(e.subscriptionId) ?? []), e])
    return m
  }

  it('each event is a consistent transition from the previous status', () => {
    for (const events of bySub().values()) {
      let status
      for (const e of events) {
        if (e.eventType === 'SUBSCRIPTION_CREATED') {
          expect(e.previousStatus).toBeNull()
        } else if (status !== undefined) {
          expect(e.previousStatus).toBe(status)
        }
        expect(e.previousStatus).not.toBe(e.status)
        status = e.status
      }
    }
  })

  it('reactivation only for previously active subscriptions, counted once as activation', () => {
    const subs = bySub()
    const reactivations = ds.subscriptionEvents.filter((e) => e.eventType === 'SUBSCRIPTION_REACTIVATED')
    expect(reactivations.length).toBeGreaterThan(0)
    const createdAt = new Map(ds.subscriptions.map((s) => [s.subscriptionId, s.createdAt]))
    for (const r of reactivations) {
      expect(isActivation(r)).toBe(true)
      const earlier = (subs.get(r.subscriptionId) ?? []).filter((e) => e.occurredAt < r.occurredAt)
      // Active earlier in the interval, or a pre-interval subscription whose history predates the mock window.
      const activeEarlier = earlier.some((e) => e.status === 'ACTIVE')
      const preInterval = calendarDateOf(createdAt.get(r.subscriptionId) ?? '') < SMALL.from
      expect(activeEarlier || preInterval).toBe(true)
    }
    // First activation (ACTIVATED) never follows an earlier ACTIVE status.
    for (const a of ds.subscriptionEvents.filter((e) => e.eventType === 'SUBSCRIPTION_ACTIVATED')) {
      const earlier = (subs.get(a.subscriptionId) ?? []).filter((e) => e.occurredAt < a.occurredAt)
      expect(earlier.some((e) => e.status === 'ACTIVE')).toBe(false)
    }
    // An event is either an activation or not — never counted twice.
    const activations = ds.subscriptionEvents.filter(isActivation)
    expect(new Set(activations.map((e) => e.eventId)).size).toBe(activations.length)
  })

  it('cancelling an already inactive subscription is not a deactivation', () => {
    const cancelledInactive = ds.subscriptionEvents.filter(
      (e) => e.eventType === 'SUBSCRIPTION_CANCELLED' && e.previousStatus !== 'ACTIVE',
    )
    expect(cancelledInactive.length).toBeGreaterThan(0)
    expect(cancelledInactive.some(isDeactivation)).toBe(false)
  })

  it('ACTIVE → expired/cancelled/deactivated is exactly one deactivation (no double counting)', () => {
    for (const events of bySub().values()) {
      for (let i = 1; i < events.length; i++) {
        const prev = events[i - 1]
        const cur = events[i]
        if (prev && cur && isDeactivation(prev) && isDeactivation(cur)) {
          // Two consecutive deactivations require a re-activation in between.
          expect(cur.previousStatus).toBe('ACTIVE')
        }
      }
    }
    const deactivations = ds.subscriptionEvents.filter(isDeactivation)
    expect(deactivations.every((e) => e.previousStatus === 'ACTIVE' && e.status !== 'ACTIVE')).toBe(true)
  })

  it('creation and first activation are different events', () => {
    const created = ds.subscriptionEvents.filter((e) => e.eventType === 'SUBSCRIPTION_CREATED')
    expect(created.length).toBeGreaterThan(0)
    expect(created.every((e) => e.status === 'PENDING' && !isActivation(e))).toBe(true)
  })
})

describe('charges', () => {
  it('raw log contains duplicate transaction IDs; the deduplicated list does not', () => {
    const ids = ds.chargeLog.map((c) => c.transactionId)
    expect(new Set(ids).size).toBeLessThan(ids.length)
    expect(new Set(ds.charges.map((c) => c.transactionId)).size).toBe(ds.charges.length)
    expect(dedupeCharges(ds.chargeLog)).toEqual(ds.charges)
  })

  it('FAILED attempts carry an error code; SUCCESS attempts do not', () => {
    expect(ds.charges.filter((c) => c.status === 'FAILED').every((c) => c.errorCode && c.errorMessage)).toBe(true)
    expect(ds.charges.filter((c) => c.status === 'SUCCESS').every((c) => !c.errorCode)).toBe(true)
  })
})

describe('aggregates reconcile with detail rows', () => {
  const metric = (key, date) => ds.dailyMetrics.find((m) => m.metricKey === key && m.date === date)?.value

  it('daily flows equal counts of detail rows', () => {
    for (const day of ['2026-11-01', '2026-11-15', '2026-11-30']) {
      const on = (iso) => calendarDateOf(iso) === day
      expect(metric('new_users', day)).toBe(ds.users.filter((u) => on(u.registeredAt)).length)
      expect(metric('vehicle_additions', day)).toBe(ds.vehicleAdditions.filter((v) => on(v.addedAt)).length)
      expect(metric('activated_subscriptions', day)).toBe(ds.subscriptionEvents.filter((e) => on(e.occurredAt) && isActivation(e)).length)
      expect(metric('deactivated_subscriptions', day)).toBe(ds.subscriptionEvents.filter((e) => on(e.occurredAt) && isDeactivation(e)).length)
      expect(metric('charge_attempts', day)).toBe(ds.charges.filter((c) => on(c.chargedAt)).length)
    }
  })

  it('snapshots equal status snapshot rows; Premium / İmtahan count users by their last status, Vəsiqələr subscriptions', () => {
    const day = '2026-11-20'
    const isDeleted = (x) => x.status === 'INACTIVE' || x.status === 'CANCELLED'
    const isNoBalance = (x) => x.status === 'NO_BALANCE' || x.status === 'PENDING' // Gözləmədə = Balans yoxdur
    for (const p of ['premium', 'exam', 'licenses']) {
      const snaps = ds.snapshotsOn(day).filter((x) => x.service === p.toUpperCase())
      expect(snaps.some((x) => x.status === 'CANCELLED'), p).toBe(true)
      expect(metric(`${p}_active`, day), p).toBe(snaps.filter((x) => x.status === 'ACTIVE').length)
      expect(metric(`${p}_no_balance`, day), p).toBe(snaps.filter(isNoBalance).length)
      if (p === 'licenses') {
        // Vəsiqələr: one row per subscription; Deaktiv = Deaktiv + Ləğv edilib.
        expect(metric(`${p}_total`, day), p).toBe(snaps.length)
        expect(metric(`${p}_inactive`, day), p).toBe(snaps.filter(isDeleted).length)
      } else {
        // Premium / İmtahan: one row per user; Deaktiv = no open subscription left.
        const byUser = new Map()
        for (const x of snaps) byUser.set(x.userId, (byUser.get(x.userId) ?? false) || !isDeleted(x))
        expect(metric(`${p}_total`, day), p).toBe(byUser.size)
        expect(metric(`${p}_inactive`, day), p).toBe([...byUser.values()].filter((open) => !open).length)
        expect(byUser.size, p).toBeLessThan(snaps.length) // several subscriptions of one user = one user
      }
      expect((metric(`${p}_active`, day) ?? 0) + (metric(`${p}_no_balance`, day) ?? 0) + (metric(`${p}_inactive`, day) ?? 0), p).toBe(metric(`${p}_total`, day))
    }
  })

  it('Avtomobillər: a deactivated vehicle is deleted → Ümumi = Aktiv + Balans yoxdur; Silinən (vehicles_inactive) = every deleted one, outside Ümumi', () => {
    for (const day of ['2026-11-01', '2026-11-20', '2026-11-30']) {
      const snaps = ds.snapshotsOn(day).filter((s) => s.service === 'VEHICLES')
      const deleted = snaps.filter((s) => s.status === 'INACTIVE' || s.status === 'CANCELLED').length
      expect(deleted, day).toBeGreaterThan(0)
      expect(metric('vehicles_inactive', day), day).toBe(deleted)
      expect(metric('vehicles_total', day), day).toBe(snaps.length - deleted)
      expect(metric('vehicles_active', day), day).toBe(snaps.filter((s) => s.status === 'ACTIVE').length)
      expect(metric('vehicles_no_balance', day), day).toBe(snaps.filter((s) => s.status === 'NO_BALANCE' || s.status === 'PENDING').length)
      expect((metric('vehicles_active', day) ?? 0) + (metric('vehicles_no_balance', day) ?? 0), day).toBe(metric('vehicles_total', day))
    }
  })

  it('users: Aktiv + Deaktiv = Ümumi; Deaktiv = accounts deleted (Silinib) by the day, the last day = the Silinib users', () => {
    for (const day of ['2026-11-01', '2026-11-15', '2026-11-30']) {
      const registered = ds.users.filter((u) => calendarDateOf(u.registeredAt) <= day)
      const deleted = registered.filter((u) => u.deletedOn && u.deletedOn <= day).length
      expect(metric('users_inactive', day)).toBe(deleted)
      expect(metric('users_active', day)).toBe(registered.length - deleted)
      expect((metric('users_active', day) ?? 0) + (metric('users_inactive', day) ?? 0)).toBe(metric('users_total', day))
    }
    expect(metric('users_inactive', SMALL.to)).toBe(ds.users.filter((u) => u.accountStatus === 'DELETED').length)
    expect(metric('users_inactive', SMALL.to)).toBeGreaterThan(metric('users_inactive', SMALL.from) ?? 0)
    for (const u of ds.users) {
      if (u.deletedOn) expect(u.deletedOn >= calendarDateOf(u.registeredAt) && u.deletedOn <= SMALL.to).toBe(true)
    }
  })

  it('Kart müştəriləri: Aktiv kart + Kartı silinmiş = Ümumi (ever added); Aktiv = a card on at the day end', () => {
    const cardOn = (u, day) => u.cardPeriods.some((p) => p.from <= day && (!p.until || p.until > day))
    for (const day of ['2026-11-01', '2026-11-15', '2026-11-30']) {
      const added = ds.users.filter((u) => u.cardFirstAt && u.cardFirstAt <= day)
      const on = added.filter((u) => cardOn(u, day)).length
      expect(metric('card_customers_total', day), day).toBe(added.length)
      expect(metric('card_customers_active', day), day).toBe(on)
      expect(metric('card_customers_deleted', day), day).toBe(added.length - on)
    }
    expect(metric('card_customers_deleted', SMALL.to)).toBeGreaterThan(0)
  })

  it('interval unique vehicles ≤ sum of daily unique values (daily uniques are never summed)', () => {
    const from = '2026-11-01'
    const to = '2026-11-30'
    const adds = ds.vehicleAdditions.filter((v) => isWithin(calendarDateOf(v.addedAt), from, to))
    const intervalUnique = aggregateUniqueFromIds(adds.map((a) => a.userId)).value ?? 0
    const dailySum = ds.dailyMetrics.filter((m) => m.metricKey === 'unique_vehicle_users').reduce((s, m) => s + (m.value ?? 0), 0)
    expect(intervalUnique).toBeLessThan(dailySum)
    expect(adds.some((a) => a.additionType === 'RE_ADDITION')).toBe(true)
    expect(new Set(adds.map((a) => a.vehicleId)).size).toBeLessThan(adds.length)
  })

  it('Premium + İmtahan is distinct users with both active, not a sum', () => {
    const day = '2026-11-30'
    const snaps = ds.snapshotsOn(day).filter((s) => s.status === 'ACTIVE')
    const premium = new Set(snaps.filter((s) => s.service === 'PREMIUM').map((s) => s.userId))
    const exam = new Set(snaps.filter((s) => s.service === 'EXAM').map((s) => s.userId))
    expect(metric('premium_exam_active_users', day)).toBe([...premium].filter((u) => exam.has(u)).length)
  })
})

describe('billing calendar (real system: charged every 30 days, the status follows the charge)', () => {
  const DAY = 86_400_000
  it('1 AZN per period (Premium / İmtahan / each vehicle 30 days, each license 90); Aktiv only after a successful charge; a failed period charge → Balans yoxdur', () => {
    const full = getDemoDataset(DEMO_CONFIG)
    expect(PERIOD_DAYS).toEqual({ PREMIUM: 30, EXAM: 30, VEHICLES: 30, LICENSES: 90 })
    expect(CHARGE_AMOUNTS).toEqual({ PREMIUM: 1, EXAM: 1, VEHICLES: 1, LICENSES: 1 })
    expect(full.charges.every((c) => c.amount === 1)).toBe(true)
    // money comes from the SMSRadar virtual balance, the operator balance or the card account
    expect(new Set(full.charges.map((c) => c.method))).toEqual(new Set(['VIRTUAL_BALANCE', 'MOBILE_BALANCE', 'BANK_CARD']))
    const chargesOf = new Map()
    for (const c of full.charges) {
      const list = chargesOf.get(c.subscriptionId)
      if (list) list.push(c)
      else chargesOf.set(c.subscriptionId, [c])
    }
    const day = (iso) => calendarDateOf(new Date(iso))
    let checkedStops = 0
    for (const e of full.subscriptionEvents) {
      const list = chargesOf.get(e.subscriptionId) ?? []
      // made Aktiv → a successful charge at that moment
      if (e.status === 'ACTIVE') expect(list.some((c) => c.status === 'SUCCESS' && c.chargedAt === e.occurredAt), e.subscriptionId).toBe(true)
      // Aktiv → Balans yoxdur → a failed charge that day
      if (e.previousStatus === 'ACTIVE' && e.status === 'NO_BALANCE') {
        expect(list.some((c) => c.status === 'FAILED' && day(c.chargedAt) === day(e.occurredAt) && c.chargedAt <= e.occurredAt), e.subscriptionId).toBe(true)
        checkedStops++
      }
    }
    expect(checkedStops).toBeGreaterThan(0)
    // within one Aktiv stretch a subscription is charged exactly once per period (30 / 90 days)
    const activations = new Set(full.subscriptionEvents.filter((e) => e.status === 'ACTIVE').map((e) => `${e.subscriptionId}|${e.occurredAt}`))
    const checkedGaps = { PREMIUM: 0, EXAM: 0, VEHICLES: 0, LICENSES: 0 }
    for (const [id, list] of chargesOf) {
      for (let i = 1; i < list.length; i++) {
        if (list[i - 1].status !== 'SUCCESS' || activations.has(`${id}|${list[i].chargedAt}`)) continue // a new period starts with its own charge
        expect(Math.round((Date.parse(day(list[i].chargedAt)) - Date.parse(day(list[i - 1].chargedAt))) / DAY), id).toBe(PERIOD_DAYS[list[i].service])
        checkedGaps[list[i].service]++
      }
    }
    for (const [service, n] of Object.entries(checkedGaps)) expect(n, service).toBeGreaterThan(0)
  })

  it('no charge after the subscription stopped: each one falls while it is Aktiv, or makes it Aktiv (user, 21.12.2026)', () => {
    const full = getDemoDataset(DEMO_CONFIG)
    const eventsOf = new Map()
    for (const e of full.subscriptionEvents) {
      const list = eventsOf.get(e.subscriptionId)
      if (list) list.push(e)
      else eventsOf.set(e.subscriptionId, [e])
    }
    const wrong = full.charges.filter((c) => {
      const events = eventsOf.get(c.subscriptionId) ?? []
      const last = events.findLast((e) => e.occurredAt <= c.chargedAt)
      // no change in the interval yet → the status it had before its first change
      const status = last ? last.status : (events[0]?.previousStatus ?? 'ACTIVE')
      return status !== 'ACTIVE'
    })
    expect(wrong.map((c) => c.subscriptionId)).toEqual([])
  })

  it('every DEMO day has charge attempts (no empty month-end days)', () => {
    const full = getDemoDataset(DEMO_CONFIG)
    const days = new Set(full.charges.map((c) => calendarDateOf(new Date(c.chargedAt))))
    for (const d of eachDay(DEMO_CONFIG.from, DEMO_CONFIG.to)) expect(days.has(d), d).toBe(true)
  }, 60_000)
})

describe('real SMSRadar statuses only — no "Naməlum", no pending charge (user, 08.12.2026)', () => {
  it('charges are Uğurlu or Uğursuz; no unknown platform, payment method, addition type, error or subscription status', () => {
    const d = getDemoDataset(SMALL)
    expect(new Set(d.charges.map((c) => c.status))).toEqual(new Set(['SUCCESS', 'FAILED']))
    expect(d.users.some((u) => u.platform === 'UNKNOWN')).toBe(false)
    expect(d.charges.some((c) => c.method === 'UNKNOWN' || c.errorCode === 'UNKNOWN_ERROR')).toBe(false)
    expect(d.vehicleAdditions.some((v) => v.additionType === 'UNKNOWN')).toBe(false)
    expect(d.subscriptionEvents.some((e) => e.status === 'UNKNOWN')).toBe(false)
  })
})

describe('a deleted account takes its subscriptions with it (user, 10.12.2026)', () => {
  it('at the deletion moment every subscription of the user is Ləğv edilib; afterwards no subscription, charge, vehicle or Avto hesabat', async () => {
    const { generateSubscriptionHistory } = await import('./history')
    const history = generateSubscriptionHistory(ds, SMALL)
    const deletedAt = new Map(ds.users.filter((u) => u.deletedAt).map((u) => [u.userId, u.deletedAt]))
    expect(deletedAt.size).toBeGreaterThan(20)
    // every user's account is deleted no earlier than it was registered
    for (const u of ds.users) if (u.deletedAt) expect(u.deletedAt > u.registeredAt, u.userId).toBe(true)
    const after = (userId, iso) => deletedAt.has(userId) && iso > deletedAt.get(userId)
    for (const s of ds.subscriptions) expect(after(s.userId, s.createdAt), s.subscriptionId).toBe(false)
    for (const e of [...ds.subscriptionEvents, ...history.events]) expect(after(e.userId, e.occurredAt), `${e.subscriptionId} ${e.eventType}`).toBe(false)
    for (const c of [...ds.chargeLog, ...history.charges]) expect(after(c.userId, c.chargedAt), c.subscriptionId).toBe(false)
    for (const v of ds.vehicleAdditions) expect(after(v.userId, v.addedAt), v.vehicleId).toBe(false)
    for (const r of ds.autoReports) expect(after(r.userId, r.attemptedAt), r.userId).toBe(false)
    // from the deletion day on, no subscription of a deleted user is open (all Deaktiv / Ləğv edilib)
    const days = eachDay(SMALL.from, SMALL.to)
    const userOf = new Map(ds.users.map((u) => [u.userId, u]))
    let checked = 0
    for (const day of [days[0], days[10], days.at(-1)]) {
      for (const s of ds.snapshotsOn(day)) {
        const u = userOf.get(s.userId)
        if (u.deletedOn && u.deletedOn <= day) {
          expect(['INACTIVE', 'CANCELLED'], `${s.subscriptionId} ${day}`).toContain(s.status)
          checked++
        }
      }
    }
    expect(checked).toBeGreaterThan(20)
    // the deletion in the interval: an open subscription is cancelled exactly at the deletion moment
    const cancels = ds.subscriptionEvents.filter((e) => e.eventType === 'SUBSCRIPTION_CANCELLED' && deletedAt.get(e.userId) === e.occurredAt)
    expect(cancels.length).toBeGreaterThan(0)
  })

  it('live: an account deleted later today is not deleted yet', () => {
    // "today" = the last day of the interval on which an account is deleted
    const u = getDemoDataset(SMALL).users.filter((x) => x.deletedOn > SMALL.from).sort((a, b) => (a.deletedOn < b.deletedOn ? 1 : -1))[0]
    expect(u).toBeTruthy()
    const today = { ...SMALL, to: u.deletedOn, referenceDate: u.deletedOn }
    expect(getDemoDataset(today).users.find((x) => x.userId === u.userId).deletedAt).toBe(u.deletedAt)
    const cut = getDemoDataset({ ...today, cutoffAt: u.deletedAt })
    expect(cut.users.find((x) => x.userId === u.userId).deletedOn).toBeNull()
    expect(cut.subscriptionEvents.some((e) => e.userId === u.userId && e.occurredAt >= u.deletedAt)).toBe(false)
  })
})

describe('Avtomobillər: a deleted vehicle never comes back (user, 10.12.2026)', () => {
  it('the total changes by exactly Yeni abunə − Silinən over any interval; nothing happens to a deleted vehicle', () => {
    const del = (s) => s === 'INACTIVE' || s === 'CANCELLED'
    const vehicleEvents = ds.subscriptionEvents.filter((e) => e.service === 'VEHICLES')
    const deletedAt = new Map()
    for (const e of vehicleEvents) {
      expect(deletedAt.has(e.subscriptionId), `${e.subscriptionId} ${e.eventType} after deletion`).toBe(false)
      if (del(e.status)) deletedAt.set(e.subscriptionId, e.occurredAt)
    }
    const total = (day) => ds.dailyMetrics.find((m) => m.date === day && m.metricKey === 'vehicles_total').value
    const days = eachDay(SMALL.from, SMALL.to)
    for (const [from, to] of [[days[1], days.at(-1)], [days[5], days[12]], [days[20], days[20]]]) {
      const inRange = vehicleEvents.filter((e) => calendarDateOf(e.occurredAt) >= from && calendarDateOf(e.occurredAt) <= to)
      const created = inRange.filter((e) => e.eventType === 'SUBSCRIPTION_CREATED').length
      const deletions = inRange.filter((e) => del(e.status) && !del(e.previousStatus)).length
      const before = eachDay(SMALL.from, from).at(-2)
      expect(total(to) - total(before), `${from} – ${to}`).toBe(created - deletions)
    }
  })
})
