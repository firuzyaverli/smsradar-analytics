import { beforeAll, describe, expect, it } from 'vitest'
import { DEMO_CONFIG } from '../../mock/config'
import { demoHistoryFrom, getDemoDataset } from '../../mock/generator'
import { generateSubscriptionHistory } from '../../mock/history'
import { LIFECYCLE_CARDS, LIFECYCLE_CHARTS, movementMonthsOf, POPULATIONS, TENURE_MODES, COMPLETED_DURATION_MODES } from '../../registry/lifecycleMetrics'
import { addDays, zonedTimeToUtc } from '../../utils/dates'
import { createAnalyticsService } from '../analyticsService'
import { asOfCutoffMs } from './periods'
import { lifecycleDailyStats } from './reconcile'
import { createLifecycleService, LIFECYCLE_EXPORT_LIMIT } from './service'
import { accessIntervalsOf, demoLifecycleSource, endReasonOf, LIFECYCLE_UNITS } from './source'

const NOW = () => new Date('2026-12-04T08:00:00Z')
const AS_OF = DEMO_CONFIG.referenceDate
const base = { dataset: 'demo', service: 'PREMIUM', asOf: AS_OF }
const svc = createLifecycleService({ now: NOW })

const count = (res, id) => res.data.buckets.find((b) => b.id === id).count
const sum = (res) => res.data.buckets.reduce((n, b) => n + b.count, 0)

describe('one base: computed from the panels\' users, subscription events and charges', () => {
  it('the same numbers as the other panels: active users = Aktiv subscriptions, total = registered users', async () => {
    const ds = getDemoDataset(DEMO_CONFIG)
    const metric = (date, key) => ds.dailyMetrics.find((m) => m.date === date && m.metricKey === key).value
    for (const date of [DEMO_CONFIG.from, '2026-08-15', AS_OF]) {
      for (const [service, key] of [['PREMIUM', 'premium_active'], ['EXAM', 'exam_active']]) {
        const s = await svc.getLifecycleSummary({ ...base, service, asOf: date, population: 'ALL' })
        expect(s.data.cards.active.value, `${date} ${service}`).toBe(metric(date, key))
        expect(s.data.total, date).toBe(metric(date, 'users_total'))
      }
      // Avtomobil / Vəsiqələr are counted per subscription: active = Aktiv, total = all subscriptions.
      for (const [service, p] of [['VEHICLES', 'vehicles'], ['LICENSES', 'licenses']]) {
        const s = await svc.getLifecycleSummary({ ...base, service, asOf: date, population: 'ALL' })
        expect(s.data.cards.active.value, `${date} ${service}`).toBe(metric(date, `${p}_active`))
        expect(s.data.total, `${date} ${service}`).toBe(metric(date, `${p}_total`)) // vehicles: deleted ones are counted nowhere
      }
    }
  }, 30_000)
  it('history before the panels\' interval agrees with the status every subscription has at its start', () => {
    const ds = getDemoDataset(DEMO_CONFIG)
    const { events } = generateSubscriptionHistory(ds, DEMO_CONFIG)
    const last = new Map()
    for (const e of events) last.set(e.subscriptionId, e.status)
    const fromMs = zonedTimeToUtc(DEMO_CONFIG.from).getTime()
    const firstInInterval = new Map()
    for (const e of ds.subscriptionEvents) if (!firstInInterval.has(e.subscriptionId)) firstInInterval.set(e.subscriptionId, e)
    expect(last.size).toBeGreaterThan(0)
    for (const [id, status] of last) {
      const first = firstInInterval.get(id)
      expect(status, id).toBe(first ? first.previousStatus : ds.statusOn(id, DEMO_CONFIG.from))
    }
    expect(events.every((e) => Date.parse(e.occurredAt) < fromMs)).toBe(true)
  })
  it('matches the real system: paid access only, complete history, exact timestamps, real stop reasons, no overlaps', () => {
    const ds = demoLifecycleSource(DEMO_CONFIG)
    expect(ds.historyFrom).toBe(demoHistoryFrom(DEMO_CONFIG))
    expect(new Set(ds.intervals.map((i) => i.accessType))).toEqual(new Set(['PAID']))
    expect(new Set(ds.users.slice(0, 500).flatMap((u) => ['PREMIUM', 'EXAM'].map((sv) => ds.coverageOf(u.userId, sv).completeness)))).toEqual(new Set(['COMPLETE']))
    expect(ds.users.every((u) => /^994\d{9}$/.test(u.phone))).toBe(true)
    // Real system: access stops only by the user, the admin / call center, or Balans yoxdur.
    expect(new Set(ds.intervals.map((i) => i.endReason).filter((r) => r !== null))).toEqual(new Set(['USER_CANCELLED', 'ADMIN_DEACTIVATED', 'NO_BALANCE']))
    // Premium / İmtahan: one open subscription per user → a user's intervals never overlap.
    // Avtomobil / Vəsiqələr: counted per subscription → one subscription's intervals never overlap.
    const byKey = new Map()
    for (const i of ds.intervals) {
      const k = LIFECYCLE_UNITS[i.service] === 'SUBSCRIPTION' ? i.subscriptionId : `${i.userId}|${i.service}`
      byKey.set(k, [...(byKey.get(k) ?? []), i])
    }
    for (const list of byKey.values()) {
      const sorted = [...list].sort((a, b) => a.startMs - b.startMs)
      for (let n = 1; n < sorted.length; n++) expect(sorted[n].startMs).toBeGreaterThanOrEqual(sorted[n - 1].endMs)
    }
    expect(demoLifecycleSource(DEMO_CONFIG)).toBe(ds)
  })
  it('status events → access intervals and stop reasons', () => {
    const ev = (status, at, extra = {}) => ({ subscriptionId: 'S1', userId: 'U1', service: 'PREMIUM', status, occurredAt: at, ...extra })
    const intervals = accessIntervalsOf([
      ev('PENDING', '2026-01-01T00:00:00Z'),
      ev('ACTIVE', '2026-01-01T00:05:00Z'),
      ev('NO_BALANCE', '2026-02-01T00:00:00Z', { eventType: 'SUBSCRIPTION_EXPIRED', initiatedBy: 'SYSTEM' }),
      ev('ACTIVE', '2026-02-10T00:00:00Z'),
      ev('INACTIVE', '2026-03-01T00:00:00Z', { initiatedBy: 'ADMIN' }),
      ev('ACTIVE', '2026-03-05T00:00:00Z'),
      { ...ev('ACTIVE', '2026-01-01T00:00:00Z'), service: 'TAXI', subscriptionId: 'T1' },
    ])
    expect(intervals.map((i) => [new Date(i.startMs).toISOString().slice(0, 10), i.endMs && new Date(i.endMs).toISOString().slice(0, 10), i.endReason])).toEqual([
      ['2026-01-01', '2026-02-01', 'NO_BALANCE'],
      ['2026-02-10', '2026-03-01', 'ADMIN_DEACTIVATED'],
      ['2026-03-05', null, null],
    ])
    expect(endReasonOf({ status: 'CANCELLED', initiatedBy: 'USER' })).toBe('USER_CANCELLED')
    expect(endReasonOf({ status: 'INACTIVE', initiatedBy: 'ADMIN' })).toBe('ADMIN_DEACTIVATED')
  })
})

describe('dataset isolation', () => {
  it('imported / real / demo datasets are UNAVAILABLE — no demo fallback', async () => {
    for (const dataset of ['imported', 'real', 'lifecycleDemo']) {
      const res = await svc.getLifecycleSummary({ ...base, dataset })
      expect(res.availability).toBe('UNAVAILABLE')
      expect(res.data).toBeNull()
    }
  })
  it('an as-of date outside the history, an unknown service or population is UNAVAILABLE', async () => {
    expect((await svc.getLifecycleSummary({ ...base, asOf: '2026-12-04' })).availability).toBe('UNAVAILABLE')
    expect((await svc.getLifecycleSummary({ ...base, asOf: addDays(demoHistoryFrom(DEMO_CONFIG), -1) })).availability).toBe('UNAVAILABLE')
    expect((await svc.getLifecycleSummary({ ...base, asOf: demoHistoryFrom(DEMO_CONFIG) })).availability).not.toBe('UNAVAILABLE')
    expect((await svc.getLifecycleSummary({ ...base, service: 'TAXI' })).availability).toBe('UNAVAILABLE')
    expect((await svc.getLifecycleSummary({ ...base, population: 'X' })).availability).toBe('UNAVAILABLE')
  })
  it('is exposed through the main analytics service', async () => {
    const main = createAnalyticsService({ now: NOW, getDb: async () => null })
    const res = await main.getLifecycleSummary(base)
    expect(res.availability).toBe('SUCCESS')
  })
})

for (const service of ['PREMIUM', 'EXAM', 'VEHICLES', 'LICENSES']) {
  for (const population of POPULATIONS) {
    describe(`reconciliation — ${service} / ${population}`, () => {
      const q = { ...base, service, population }
      let summary
      let cards
      beforeAll(async () => {
        summary = await svc.getLifecycleSummary(q)
        cards = Object.fromEntries(Object.entries(summary.data.cards).map(([k, v]) => [k, v.value]))
      })

      it('card 4 is NOT_APPLICABLE outside ALL', () => {
        const c = summary.data.cards.neverSubscribed
        if (population === 'ALL') expect(c.availability).toBe('SUCCESS')
        else expect(c).toEqual({ availability: 'NOT_APPLICABLE', value: null })
      })

      it('chart 2 = population; its ACTIVE / FORMER / NEVER buckets = cards 1 / 3 / 4', async () => {
        const res = await svc.getUserBaseDistribution(q)
        expect(sum(res)).toBe(summary.data.total)
        expect(count(res, 'ACTIVE')).toBe(cards.active)
        expect(count(res, 'FORMER')).toBe(cards.former)
        if (population === 'ALL') expect(count(res, 'NEVER_SUBSCRIBED')).toBe(cards.neverSubscribed)
        else expect(count(res, 'NEVER_SUBSCRIBED')).toBe(0)
        expect(cards.everUsed).toBeGreaterThanOrEqual(cards.active + cards.former)
      })

      it('total breakdown = chart 2 buckets; everyone who used the service has paid', async () => {
        const res = await svc.getUserBaseDistribution(q)
        for (const b of res.data.buckets) expect(summary.data.segments[b.id]).toBe(b.count)
        // No free access in the real system: everyone who used the service has paid; nobody is unknown.
        const everPaid = await svc.getLifecycleSummary({ ...q, population: 'EVER_PAID' })
        if (population === 'ALL') expect(everPaid.data.total).toBe(cards.everUsed)
        expect(summary.data.segments.UNKNOWN).toBe(0)
        const list = await svc.getLifecycleUsers({ ...q, cardId: 'total', limit: 1 })
        expect(list.data.total).toBe(summary.data.total)
      })

      it('active charts (1, 7) and cumulative indicators sum to card 1', async () => {
        for (const tenureMode of TENURE_MODES) {
          const t = await svc.getActiveSubscriberTenure({ ...q, tenureMode })
          expect(t.data.mode).toBe(tenureMode)
          expect(sum(t)).toBe(cards.active)
        }
        const comp = await svc.getActiveSubscriberComposition(q)
        expect(sum(comp)).toBe(cards.active)
        expect(count(comp, 'RETURNING')).toBe(cards.returningActive)
        const cum = await svc.getCumulativeActivationMetrics(q)
        expect(count(cum, 'LAST_12M') + count(cum, 'OLDER_1Y') + count(cum, 'UNKNOWN')).toBe(cards.active)
        expect(count(cum, 'LAST_1M')).toBeLessThanOrEqual(count(cum, 'LAST_3M'))
        expect(count(cum, 'LAST_3M')).toBeLessThanOrEqual(count(cum, 'LAST_6M'))
        expect(count(cum, 'LAST_6M')).toBeLessThanOrEqual(count(cum, 'LAST_12M'))
      })

      it('former charts (3, 4, 5, 6) sum to card 3; chart 3 bucket "1" = card 5', async () => {
        const freq = await svc.getFormerSubscriberFrequency(q)
        expect(sum(freq)).toBe(cards.former)
        expect(count(freq, 'P1')).toBe(cards.singlePeriodInactive)
        for (const completedDurationMode of COMPLETED_DURATION_MODES) {
          expect(sum(await svc.getSubscriptionDurationDistribution({ ...q, completedDurationMode }))).toBe(cards.former)
        }
        expect(sum(await svc.getChurnRecencyDistribution(q))).toBe(cards.former)
        expect(sum(await svc.getDeactivationReasonDistribution(q))).toBe(cards.former)
      })
    })
  }
}

describe('every tab: subscribed + history trees', () => {
  const PREFIX = { PREMIUM: 'premium', EXAM: 'exam', LICENSES: 'licenses', VEHICLES: 'vehicles' }
  for (const service of Object.keys(PREFIX)) {
    it(`${service}: Aktiv + Balans yoxdur + Deaktiv = total = the Ümumi panel's cards; history parts = the same people; each part = its list`, async () => {
      const ds = getDemoDataset(DEMO_CONFIG)
      const metric = (date, key) => ds.dailyMetrics.find((m) => m.date === date && m.metricKey === key)?.value ?? 0
      const p = PREFIX[service]
      for (const asOf of ['2026-08-15', AS_OF]) {
        const q = { ...base, service, asOf, population: 'ALL' }
        const { subscribed, segments, open, cards } = (await svc.getLifecycleSummary(q)).data
        const { active, noBalance, deactivated } = subscribed.parts
        expect(subscribed.total, asOf).toBe(segments.ACTIVE + segments.FORMER + segments.NEVER_PAID)
        expect(active + noBalance + deactivated, asOf).toBe(subscribed.total)
        expect(active, asOf).toBe(cards.active.value)
        expect(active + noBalance, asOf).toBe(open.total)
        // One count everywhere: the Ümumi panel shows the same numbers on that day.
        expect(active, `${asOf} active`).toBe(metric(asOf, `${p}_active`))
        expect(noBalance, `${asOf} noBalance`).toBe(metric(asOf, `${p}_no_balance`))
        // Avtomobillər: the analytics shows the base; Silinən (vehicles_inactive) is outside it
        expect(deactivated, `${asOf} deactivated`).toBe(service === 'VEHICLES' ? 0 : metric(asOf, `${p}_inactive`))
        expect(subscribed.total, `${asOf} total`).toBe(metric(asOf, `${p}_total`))
        if (service === 'VEHICLES') expect(deactivated, asOf).toBe(0) // deleted vehicles are counted nowhere
        if (PREFIX[service] === 'vehicles' || PREFIX[service] === 'licenses') {
          // like Premium: from all users (the same Ümumi istifadəçilər) → without / with a subscription
          const { users } = (await svc.getLifecycleSummary(q)).data
          const premium = (await svc.getLifecycleSummary({ ...q, service: 'PREMIUM' })).data
          expect(users.total, `${asOf} users`).toBe(premium.total)
          expect(users.total, asOf).toBe(metric(asOf, 'users_total'))
          expect(users.none + users.owners, asOf).toBe(users.total)
          const deleted = (x) => x.status === 'INACTIVE' || x.status === 'CANCELLED'
          const rows = ds.snapshotsOn(asOf).filter((x) => x.service === service && (service === 'LICENSES' || !deleted(x)))
          expect(users.owners, `${asOf} owners`).toBe(new Set(rows.map((x) => x.userId)).size)
          expect(users.owners, asOf).toBeLessThanOrEqual(subscribed.total) // one user may have several
        }
        expect(cards.neverPaid, asOf).toBeUndefined() // never charged = Balans yoxdur, not its own group
        // history: active first + returning = Aktiv; once + several times (not active) = Balans yoxdur + Deaktiv
        expect(cards.activeFirst.value + cards.returningActive.value, asOf).toBe(active)
        expect(cards.onceInactive.value + cards.multiInactive.value + cards.neverActive.value, asOf).toBe(noBalance + deactivated)
        for (const id of ['subscribed', 'activeFirst', 'onceInactive', 'multiInactive', 'neverActive', ...Object.keys(subscribed.parts)]) {
          const list = await svc.getLifecycleUsers({ ...q, cardId: id, limit: 1 })
          expect(list.data.total, `${asOf} ${id}`).toBe(id === 'subscribed' ? subscribed.total : cards[id]?.value ?? subscribed.parts[id])
        }
      }
    }, 30_000)
  }
})

describe('drill-down = counts', () => {
  it('every chart bucket and card count equals its detail list total', async () => {
    const q = { ...base, population: 'ALL' }
    const summary = await svc.getLifecycleSummary(q)
    for (const card of LIFECYCLE_CARDS) {
      const list = await svc.getLifecycleUsers({ ...q, cardId: card.id, limit: 1 })
      expect(list.data.total).toBe(summary.data.cards[card.id].value)
    }
    const methods = {
      tenure: 'getActiveSubscriberTenure',
      cumulative: 'getCumulativeActivationMetrics',
      userBase: 'getUserBaseDistribution',
      frequency: 'getFormerSubscriberFrequency',
      completedDuration: 'getSubscriptionDurationDistribution',
      churnRecency: 'getChurnRecencyDistribution',
      deactivationReason: 'getDeactivationReasonDistribution',
      composition: 'getActiveSubscriberComposition',
    }
    for (const [chartId, method] of Object.entries(methods)) {
      const chart = LIFECYCLE_CHARTS[chartId]
      const modes = chart.modes ?? [undefined]
      for (const mode of modes) {
        const res = await svc[method]({ ...q, tenureMode: mode, completedDurationMode: mode })
        for (const b of res.data.buckets) {
          const list = await svc.getLifecycleUsers({ ...q, chartId, categoryId: b.id, mode, limit: 1 })
          expect(list.data.total, `${chartId}/${mode}/${b.id}`).toBe(b.count)
        }
      }
    }
  })
  it.each(['PREMIUM', 'EXAM', 'VEHICLES', 'LICENSES'])('monthly movement (%s): 12 months up to as-of, each figure equals its list, chained active counts', async (service) => {
    const q = { ...base, service, population: 'ALL' }
    const res = await svc.getMonthlyMovement(q)
    const { months } = res.data
    expect(months.map((m) => m.month)).toEqual(movementMonthsOf(AS_OF, demoHistoryFrom(DEMO_CONFIG)))
    expect(months).toHaveLength(12)
    expect(months.at(-1).month).toBe(AS_OF.slice(0, 7))
    const summary = await svc.getLifecycleSummary(q)
    // The as-of month's end = the cutoff → active at its end = "Hazırda aktiv".
    expect(months.at(-1).ACTIVE_END).toBe(summary.data.cards.active.value)
    for (let i = 1; i < months.length; i += 1) expect(months[i].activeStart).toBe(months[i - 1].ACTIVE_END)
    expect(months.some((m) => m.NEW > 0 && m.RETURNING > 0 && m.STOPPED > 0)).toBe(true)
    // Each user once per category; everything IN the month counts (no netting): whoever became
    // active is in ACTIVATED, whoever stopped is in STOPPED, even if they came back.
    for (const m of months) {
      expect(m.ACTIVATED, m.month).toBe(m.NEW + m.RETURNING)
      // the month identity (user, 12.12.2026)
      expect(m.ACTIVATED - m.STOPPED, m.month).toBe(m.ACTIVE_END - m.activeStart)
    }
    for (const m of months.slice(-2)) {
      expect(Object.values(m.stopReasons).reduce((a, b) => a + b, 0)).toBe(m.STOPPED)
      for (const id of ['REGISTERED', 'ACTIVATED', 'NEW', 'RETURNING', 'STOPPED', 'ACTIVE_END']) {
        const list = await svc.getLifecycleUsers({ ...q, chartId: 'monthly', categoryId: id, mode: m.month, limit: 1 })
        expect(list.data.total, `${m.month}/${id}`).toBe(m[id])
      }
    }
  })
  it('month-flow charts: every category of every month equals its list; they agree with the movement', async () => {
    const q = { ...base, population: 'ALL' }
    const movement = (await svc.getMonthlyMovement(q)).data.months
    const flows = ['monthlyFlow', 'frequencyFlow']
    const groupSum = (m, group, chartId) =>
      m.buckets.filter((b) => LIFECYCLE_CHARTS[chartId].categories.find((c) => c.id === b.id).group === group).reduce((n, b) => n + b.count, 0)
    for (const chartId of flows) {
      const res = await svc.getChartTrend({ ...q, chartId })
      expect(res.data.months.map((m) => m.month)).toEqual(movement.map((m) => m.month))
      res.data.months.forEach((m, i) => {
        const mv = movement[i]
        const groups = LIFECYCLE_CHARTS[chartId].groups
        // Deactivated = every user who stopped in the month (each lands in exactly one bucket).
        if (groups.includes('DEACTIVATED')) expect(groupSum(m, 'DEACTIVATED', chartId), `${chartId} ${m.month}`).toBe(mv.STOPPED)
        if (chartId === 'monthlyFlow') {
          expect(groupSum(m, 'ACTIVATED', chartId)).toBe(mv.NEW + mv.RETURNING)
          expect(groupSum(m, 'REGISTERED', chartId)).toBe(mv.REGISTERED)
          expect([m.activeEnd, m.activeStart]).toEqual([mv.ACTIVE_END, mv.activeStart])
        }
      })
      const last = res.data.months.at(-1)
      for (const b of last.buckets) {
        const list = await svc.getLifecycleUsers({ ...q, chartId, categoryId: b.id, mode: last.month, limit: 1 })
        expect(list.data.total, `${chartId}/${b.id}`).toBe(b.count)
      }
    }
    // Only the as-of month can be unfinished; an as-of on a month's last day closes it.
    const trend = (await svc.getChartTrend({ ...q, chartId: 'monthlyFlow' })).data.months
    expect(trend.map((m) => m.partial)).toEqual(trend.map((m, i) => i === trend.length - 1))
    const closed = (await svc.getChartTrend({ ...q, asOf: '2026-11-30', chartId: 'monthlyFlow' })).data.months
    expect(closed.some((m) => m.partial)).toBe(false)
    expect((await svc.getChartTrend({ ...q, chartId: 'tenure' })).availability).toBe('UNAVAILABLE')
    expect((await svc.getChartTrend({ ...q, chartId: 'monthly' })).availability).toBe('UNAVAILABLE')
  })

  it('registration tenure: Aktiv + Balans yoxdur at each month end (= the panels\' cards), split by time since registration', async () => {
    const q = { ...base, population: 'ALL' }
    const res = await svc.getChartTrend({ ...q, chartId: 'registrationTenureFlow' })
    const ds = getDemoDataset(DEMO_CONFIG)
    const metric = (key, day) => ds.dailyMetrics.find((m) => m.metricKey === key && m.date === day)?.value
    const monthEndDay = (month) => {
      const [y, mo] = month.split('-').map(Number)
      const last = addDays(mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, '0')}-01`, -1)
      return last > AS_OF ? AS_OF : last
    }
    let compared = 0
    for (const m of res.data.months) {
      expect(m.buckets.find((b) => b.id === 'UNKNOWN').count, m.month).toBe(0) // registration time is exact
      const day = monthEndDay(m.month)
      if (day < DEMO_CONFIG.from) continue // the panels' metrics start at the demo interval
      const panel = metric('premium_active', day) + metric('premium_no_balance', day)
      expect(m.buckets.reduce((n, b) => n + b.count, 0), m.month).toBe(panel)
      compared++
    }
    expect(compared).toBeGreaterThan(0)
    // Independent recount of the last (as-of) month from the panels' subscription statuses on the as-of day.
    const last = res.data.months.at(-1)
    const cutoff = asOfCutoffMs(AS_OF)
    const registered = new Map(ds.users.map((u) => [u.userId, Date.parse(u.registeredAt)]))
    const open = new Set(ds.snapshotsOn(AS_OF).filter((s) => s.service === 'PREMIUM' && ['ACTIVE', 'NO_BALANCE', 'PENDING'].includes(s.status)).map((s) => s.userId))
    const days = [...open].map((id) => (cutoff - registered.get(id)) / 86_400_000)
    const expected = { D0_30: [0, 30], D30_90: [30, 90], D90_180: [90, 180], D180_365: [180, 365], D365_PLUS: [365, Infinity] }
    for (const [id, [lo, hi]] of Object.entries(expected)) {
      expect(last.buckets.find((b) => b.id === id).count, id).toBe(days.filter((d) => d >= lo && d < hi).length)
      const list = await svc.getLifecycleUsers({ ...q, chartId: 'registrationTenureFlow', categoryId: id, mode: last.month, limit: 1 })
      expect(list.data.total, id).toBe(last.buckets.find((b) => b.id === id).count)
    }
    // More than the active users alone: Balans yoxdur is included.
    const movement = (await svc.getMonthlyMovement(q)).data.months
    expect(open.size).toBeGreaterThan(movement.at(-1).ACTIVE_END)
    // The summary's Aktiv + Balans yoxdur = the same users.
    expect((await svc.getLifecycleSummary(q)).data.open.total).toBe(open.size)
    expect(last.buckets.find((b) => b.id === 'D0_30').count).toBeGreaterThan(0)
    expect(last.buckets.find((b) => b.id === 'D365_PLUS').count).toBeGreaterThan(0)
  })

  it('never subscribed = no subscription of the service at all; subscribed but never paid = its own segment', async () => {
    const q = { ...base, population: 'ALL' }
    const ds = getDemoDataset(DEMO_CONFIG)
    const cutoff = asOfCutoffMs(AS_OF)
    const subscribed = new Set(ds.subscriptions.filter((x) => x.service === 'PREMIUM' && Date.parse(x.createdAt) < cutoff).map((x) => x.userId))
    const rowsOf = async (categoryId) => (await svc.getLifecycleUsers({ ...q, chartId: 'userBase', categoryId, limit: LIFECYCLE_EXPORT_LIMIT })).data.rows
    const never = await rowsOf('NEVER_SUBSCRIBED')
    const neverPaid = await rowsOf('NEVER_PAID')
    expect(never.some((r) => subscribed.has(r.userId))).toBe(false)
    expect(neverPaid.length).toBeGreaterThan(0)
    expect(neverPaid.every((r) => subscribed.has(r.userId) && r.observedPeriodCount === 0)).toBe(true)
    const summary = (await svc.getLifecycleSummary(q)).data
    expect(summary.cards.neverSubscribed.value).toBe(never.length)
    expect(summary.segments.ACTIVE + summary.segments.FORMER + summary.segments.NEVER_PAID + summary.segments.NEVER_SUBSCRIBED).toBe(summary.total)
  })

  it('monthly movement starts at the history start for an early as-of date', () => {
    expect(movementMonthsOf('2023-03-10', '2022-12-03')).toEqual(['2022-12', '2023-01', '2023-02', '2023-03'])
    expect(movementMonthsOf('2026-02-01', '2022-12-03')[0]).toBe('2025-03')
  })

  it('lists full phones, pages, searches and caps at the export limit', async () => {
    const q = { ...base, population: 'ALL', cardId: 'active' }
    const page = await svc.getLifecycleUsers({ ...q, limit: 10, offset: 5 })
    expect(page.data.rows).toHaveLength(10)
    expect(page.data.rows[0].phone).toMatch(/^994\d{9}$/)
    expect(page.data.rows[0].periods).toBeUndefined()
    const one = await svc.getLifecycleUsers({ ...q, search: page.data.rows[0].userId })
    expect(one.data.rows.map((r) => r.userId)).toContain(page.data.rows[0].userId)
    // phone (user, 12.12.2026): 0… / 994… / bare give the same rows
    const phone = page.data.rows[0].phone
    const ids = async (search) => (await svc.getLifecycleUsers({ ...q, search, limit: 100_000 })).data.rows.map((r) => r.rowId)
    const by994 = await ids(phone)
    expect(by994.length).toBeGreaterThan(0)
    for (const term of [`0${phone.slice(3)}`, phone.slice(3)]) expect(await ids(term), term).toEqual(by994)
    const all = await svc.getLifecycleUsers({ ...q, limit: 10_000_000 })
    expect(all.data.rows.length).toBeLessThanOrEqual(LIFECYCLE_EXPORT_LIMIT + 1)
  })
})

describe('raw-data reconciliation and timeline', () => {
  it('card 1 equals an independent count of open access intervals at the cutoff (known histories)', async () => {
    const ds = demoLifecycleSource(DEMO_CONFIG)
    for (const service of ['PREMIUM', 'EXAM']) {
      const stats = lifecycleDailyStats(ds, service, AS_OF)
      const summary = await svc.getLifecycleSummary({ ...base, service })
      expect(summary.data.cards.active.value).toBe(stats.activeUsers)
      expect(stats.successfulCharges).toBeGreaterThanOrEqual(stats.uniqueChargedSubscriptions)
    }
  })
  it('an earlier as-of date ignores later events', async () => {
    const early = await svc.getLifecycleSummary({ ...base, asOf: '2025-06-01' })
    const late = await svc.getLifecycleSummary(base)
    expect(early.data.total).toBeLessThan(late.data.total)
    const ds = demoLifecycleSource(DEMO_CONFIG)
    expect(early.data.cards.active.value).toBe(lifecycleDailyStats(ds, 'PREMIUM', '2025-06-01').activeUsers)
  })
  it('timeline returns periods, pauses and charges before the cutoff only', async () => {
    const list = await svc.getLifecycleUsers({ ...base, cardId: 'returningActive', limit: 1 })
    const userId = list.data.rows[0].userId
    const asOf = '2025-01-15'
    const res = await svc.getUserSubscriptionTimeline({ ...base, asOf, userId })
    if (res.availability === 'EMPTY') return
    const cutoff = new Date('2025-01-15T20:00:00Z').toISOString()
    for (const c of res.data.charges) expect(c.chargedAt < cutoff).toBe(true)
    for (const p of res.data.periods) expect(p.startedAt < cutoff).toBe(true)
    expect(res.data.pauses).toHaveLength(Math.max(0, res.data.periods.length - 1))
    const full = await svc.getUserSubscriptionTimeline({ ...base, userId })
    expect(full.data.lifecycle.hasConfirmedReactivation).toBe(true)
    expect(full.data.periods.length).toBeGreaterThanOrEqual(2)
  })
  it.each(['VEHICLES', 'LICENSES'])('%s: one row per subscription, independent count, drill-down and timeline by subscription', async (service) => {
    const ds = demoLifecycleSource(DEMO_CONFIG)
    const q = { ...base, service, population: 'ALL' }
    const summary = await svc.getLifecycleSummary(q)
    const open = new Set(ds.intervals.filter((i) => i.service === service && i.endMs === null).map((i) => i.subscriptionId))
    expect(summary.data.cards.active.value).toBe(open.size)
    for (const card of LIFECYCLE_CARDS) {
      const list = await svc.getLifecycleUsers({ ...q, cardId: card.id, limit: 1 })
      expect(list.data.total, card.id).toBe(summary.data.cards[card.id].value)
    }
    const all = await svc.getLifecycleUsers({ ...q, cardId: 'active', limit: 10_000 })
    const rows = all.data.rows
    expect(new Set(rows.map((r) => r.rowId)).size).toBe(rows.length)
    expect(rows.every((r) => r.rowId === r.subscriptionId && open.has(r.subscriptionId))).toBe(true)
    // A user with several cars / licenses is several rows.
    expect(new Set(rows.map((r) => r.userId)).size).toBeLessThan(rows.length)
    const found = await svc.getLifecycleUsers({ ...q, cardId: 'active', search: rows[0].subscriptionDisplay })
    expect(found.data.rows.map((r) => r.rowId)).toContain(rows[0].rowId)
    const returning = await svc.getLifecycleUsers({ ...q, cardId: 'returningActive', limit: 1 })
    const row = returning.data.rows[0]
    const t = await svc.getUserSubscriptionTimeline({ ...q, rowId: row.rowId, userId: row.userId })
    expect(t.data.periods.length).toBeGreaterThanOrEqual(2)
    expect(t.data.charges.every((c) => c.subscriptionId === row.subscriptionId)).toBe(true)
  })
})

describe('every tab, month by month = the Ümumi panel (user, 10.12.2026: Avtomobillər differed)', () => {
  for (const [service, p] of [['PREMIUM', 'premium'], ['EXAM', 'exam'], ['VEHICLES', 'vehicles'], ['LICENSES', 'licenses']]) {
    it(`${service}: every month's end Aktiv and Aktiv + Balans yoxdur = the panel's card that day; a vehicle deleted later still counts in its months`, async () => {
      const ds = getDemoDataset(DEMO_CONFIG)
      const metric = (date, key) => ds.dailyMetrics.find((m) => m.date === date && m.metricKey === key)?.value
      const q = { ...base, service, population: 'ALL' }
      const trend = async (chartId) => (await svc.getChartTrend({ ...q, chartId })).data.months
      const [flow, openT] = await Promise.all(['monthlyFlow', 'registrationTenureFlow'].map(trend))
      const total = (m) => m.buckets.reduce((n, b) => n + b.count, 0)
      let checked = 0
      for (const [i, m] of flow.entries()) {
        const day = m.month === AS_OF.slice(0, 7) ? AS_OF : addDays(`${flow[i + 1]?.month ?? m.month}-01`, -1)
        if (metric(day, `${p}_active`) === undefined) continue // before the panels' interval
        expect(m.activeEnd, `${m.month} Aktiv`).toBe(metric(day, `${p}_active`))
        expect(total(openT[i]), `${m.month} Aktiv + Balans yoxdur`).toBe(metric(day, `${p}_active`) + metric(day, `${p}_no_balance`))
        checked++
      }
      expect(checked).toBeGreaterThan(6)
      // the last full month's "Ay sonu aktiv" opens a list of the same size
      const prev = flow.at(-2)
      const list = await svc.getLifecycleUsers({ ...q, chartId: 'monthly', categoryId: 'ACTIVE_END', mode: prev.month, limit: 1 })
      expect(list.data.total).toBe(prev.activeEnd)
      // and today's card still leaves deleted vehicles out
      const { subscribed } = (await svc.getLifecycleSummary(q)).data
      expect(subscribed.total).toBe(metric(AS_OF, `${p}_total`))
    }, 60_000)
  }
})

describe('Premium tab audit (09.12.2026): every chart agrees with the cards and the Ümumi panel, month by month', () => {
  it('month flow balances, frequency = deactivated, tenure = panel Aktiv / Aktiv + Balans yoxdur, cumulative nests; every last-month bucket = its list', async () => {
    const ds = getDemoDataset(DEMO_CONFIG)
    const metric = (date, key) => ds.dailyMetrics.find((m) => m.date === date && m.metricKey === key).value
    const q = { ...base, population: 'ALL' }
    const { subscribed, open } = (await svc.getLifecycleSummary(q)).data
    const trend = async (chartId) => (await svc.getChartTrend({ ...q, chartId })).data.months
    const [flow, freq, openT, activeT] = await Promise.all(['monthlyFlow', 'frequencyFlow', 'registrationTenureFlow', 'registrationTenureActiveFlow'].map(trend))
    const reasons = ['USER_CANCELLED', 'NO_BALANCE', 'ADMIN_DEACTIVATED', 'OTHER', 'UNKNOWN']
    const total = (m) => m.buckets.reduce((n, b) => n + b.count, 0)
    const bucket = (m, id) => m.buckets.find((b) => b.id === id).count
    flow.forEach((m, i) => {
      const deactivated = reasons.reduce((n, id) => n + bucket(m, id), 0)
      expect(bucket(m, 'NEW') + bucket(m, 'RETURNING'), m.month).toBeGreaterThanOrEqual(m.activeEnd - m.activeStart)
      expect(total(freq[i]), m.month).toBe(deactivated)
      expect(total(activeT[i]), m.month).toBe(m.activeEnd)
      // month end (the as-of day in the current month) = the Ümumi panel's Premium card
      const day = m.month === AS_OF.slice(0, 7) ? AS_OF : addDays(`${flow[i + 1]?.month ?? m.month}-01`, -1)
      expect(m.activeEnd, m.month).toBe(metric(day, 'premium_active'))
      expect(total(openT[i]), m.month).toBe(metric(day, 'premium_active') + metric(day, 'premium_no_balance'))
    })
    expect(flow.at(-1).activeEnd).toBe(subscribed.parts.active)
    expect(total(openT.at(-1))).toBe(open.total)

    const c = Object.fromEntries((await svc.getCumulativeActivationMetrics(q)).data.buckets.map((b) => [b.id, b.count]))
    expect(c.LAST_1M <= c.LAST_3M && c.LAST_3M <= c.LAST_6M && c.LAST_6M <= c.LAST_12M).toBe(true)
    expect(c.LAST_12M + c.OLDER_1Y + c.UNKNOWN).toBe(subscribed.parts.active)

    for (const [chartId, months] of [['monthlyFlow', flow], ['frequencyFlow', freq], ['registrationTenureFlow', openT], ['registrationTenureActiveFlow', activeT]]) {
      const m = months.at(-1)
      for (const b of m.buckets) {
        const list = await svc.getLifecycleUsers({ ...q, chartId, categoryId: b.id, mode: m.month, limit: 1 })
        expect(list.data.total, `${chartId} ${b.id}`).toBe(b.count)
      }
    }
  }, 60_000)
})

describe('Silinən / Deaktiv edən = the analytics "Deaktiv olan" by the user / admin (user, 10.12.2026)', () => {
  it('every tab, every month: getSubscriptionSummary "Aktiv ikən" deletions = analytics İstifadəçi + Admin deaktiv edib + deactivated but Aktiv again at the month end', async () => {
    const service0 = createAnalyticsService({ getDb: () => Promise.reject(new Error('no db')), now: () => new Date(`${DEMO_CONFIG.referenceDate}T12:00:00Z`) })
    for (const service of ['PREMIUM', 'EXAM', 'VEHICLES', 'LICENSES']) {
      const months = (await service0.getChartTrend({ dataset: 'demo', service, asOf: DEMO_CONFIG.referenceDate, population: 'ALL', chartId: 'monthlyFlow' })).data.months
      for (const m of months.slice(-4)) {
        const from = `${m.month}-01`
        const to = m.partial ? DEMO_CONFIG.referenceDate : addDays(`${months[months.indexOf(m) + 1]?.month ?? m.month}-01`, -1)
        const card = (await service0.getSubscriptionSummary({ dataset: 'demo', from, to, service })).data
        const bucket = (id) => m.buckets.find((b) => b.id === id).count
        expect(card.deletionsFromActive, `${service} ${m.month}`).toBe(bucket('USER_CANCELLED') + bucket('ADMIN_DEACTIVATED') + m.deactivatedBack)
        expect(card.deletions, `${service} ${m.month}`).toBe(card.deletionsFromActive + card.deletionsFromNoBalance)
      }
    }
  }, 120_000)
})
