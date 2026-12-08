import { beforeAll, describe, expect, it, vi } from 'vitest'
import { METRICS } from '../registry/metrics'
import { aggregateUniqueFromIds } from '../utils/aggregation'
import { calendarDateOf, eachDay, isWithin } from '../utils/dates'
import { DEMO_CONFIG } from './config'
import { billingDayIn, dedupeCharges, generateDemoDataset, getDemoDataset, isActivation, isDeactivation } from './generator'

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

  it('snapshots equal status snapshot rows; Deaktiv counts INACTIVE + CANCELLED (deleted)', () => {
    const day = '2026-11-20'
    const snaps = ds.snapshotsOn(day).filter((s) => s.service === 'PREMIUM')
    expect(metric('premium_total', day)).toBe(snaps.length)
    expect(metric('premium_active', day)).toBe(snaps.filter((s) => s.status === 'ACTIVE').length)
    expect(metric('premium_inactive', day)).toBe(snaps.filter((s) => s.status === 'INACTIVE' || s.status === 'CANCELLED').length)
    expect(snaps.some((s) => s.status === 'CANCELLED')).toBe(true)
    // Other statuses exist, so total − active ≠ inactive.
    expect((metric('premium_total', day) ?? 0) - (metric('premium_active', day) ?? 0)).toBeGreaterThan(metric('premium_inactive', day) ?? 0)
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

describe('billing calendar', () => {
  it('billing day 29–31 falls on the last day of shorter months', () => {
    expect(billingDayIn('2026-11-30', 31)).toBe(30)
    expect(billingDayIn('2027-02-28', 30)).toBe(28)
    expect(billingDayIn('2026-12-31', 31)).toBe(31)
    expect(billingDayIn('2026-11-15', 15)).toBe(15)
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
