import { describe, expect, it } from 'vitest'
import { LIFECYCLE_CHARTS } from '../../registry/lifecycleMetrics'
import {
  COMPLETED_DURATION_BUCKETS,
  cumulativeIndicatorsOf,
  DAY_MS,
  durationBucket,
  durationErrorMs,
  RECENCY_BUCKETS,
  TENURE_BUCKETS,
} from './durations'
import { computeLifecycle, segmentOf } from './lifecycle'
import { asOfCutoffMs, clipAtCutoff, evaluateCoverage, reconstructPeriods } from './periods'

const AS_OF = '2026-12-03'
const CUTOFF = asOfCutoffMs(AS_OF)
const day = (n) => n * DAY_MS
const REG = CUTOFF - day(1000)

const iv = (startMs, endMs, extra = {}) => ({
  subscriptionId: extra.subscriptionId ?? 's1',
  startMs,
  endMs,
  accessType: 'PAID',
  endReason: endMs === null ? null : 'USER_CANCELLED',
  endReasonConfirmed: true,
  precision: 'SECOND',
  ...extra,
})

const user = { userId: '1', phone: '994501234567', maskedPhone: '99450***4567', registeredAt: new Date(REG).toISOString(), registeredAtMs: REG }
const completeCov = { completeness: 'COMPLETE', coverageFromMs: REG, coverageThroughMs: null, missingIntervals: [], timestampPrecision: 'SECOND' }

const life = (intervals, coverageRaw = completeCov, charges = []) =>
  computeLifecycle({ user, service: 'PREMIUM', history: { intervals, charges }, coverageRaw, asOf: AS_OF })

describe('as-of cutoff (Asia/Baku)', () => {
  it('is the next day 00:00 Baku, i.e. 20:00 UTC of the as-of date', () => {
    expect(new Date(CUTOFF).toISOString()).toBe('2026-12-03T20:00:00.000Z')
  })
  it('an interval ending exactly at the cutoff is closed; one running past it is open', () => {
    expect(clipAtCutoff([iv(CUTOFF - day(5), CUTOFF)], CUTOFF)[0].endMs).toBe(CUTOFF)
    const open = clipAtCutoff([iv(CUTOFF - day(5), CUTOFF + 1)], CUTOFF)[0]
    expect(open.endMs).toBeNull()
    expect(open.endReason).toBeNull()
  })
  it('drops intervals starting at/after the cutoff (future events)', () => {
    expect(clipAtCutoff([iv(CUTOFF, null)], CUTOFF)).toEqual([])
  })
})

describe('duration buckets', () => {
  it('min is inclusive, max exclusive', () => {
    expect(durationBucket(day(30), 0, TENURE_BUCKETS)).toBe('D30_90')
    expect(durationBucket(day(30) - 1, 0, TENURE_BUCKETS)).toBe('D0_30')
    expect(durationBucket(0, 0, COMPLETED_DURATION_BUCKETS)).toBe('D0_1')
    expect(durationBucket(day(1), 0, COMPLETED_DURATION_BUCKETS)).toBe('D1_7')
    expect(durationBucket(day(730), 0, COMPLETED_DURATION_BUCKETS)).toBe('D730_PLUS')
    expect(durationBucket(day(1095), 0, TENURE_BUCKETS)).toBe('D1095_PLUS')
    expect(durationBucket(day(7), 0, RECENCY_BUCKETS)).toBe('D7_30')
  })
  it('null / unknown precision → UNKNOWN, never a guessed bucket', () => {
    expect(durationBucket(null, 0, TENURE_BUCKETS)).toBe('UNKNOWN')
    expect(durationBucket(day(10), null, TENURE_BUCKETS)).toBe('UNKNOWN')
    expect(durationErrorMs('SECOND', 'UNKNOWN')).toBeNull()
  })
  it('an uncertainty range crossing a boundary → UNKNOWN; inside one bucket → that bucket', () => {
    expect(durationBucket(day(30), day(1), TENURE_BUCKETS)).toBe('UNKNOWN')
    expect(durationBucket(day(60), day(1), TENURE_BUCKETS)).toBe('D30_90')
    expect(durationBucket(day(1) + 30_000, 60_000, COMPLETED_DURATION_BUCKETS)).toBe('UNKNOWN')
  })
  it('cumulative indicators overlap; LAST_12M / OLDER_1Y / UNKNOWN partition', () => {
    expect(cumulativeIndicatorsOf(day(20), 0)).toEqual(['LAST_1M', 'LAST_3M', 'LAST_6M', 'LAST_12M'])
    expect(cumulativeIndicatorsOf(day(365), 0)).toEqual(['OLDER_1Y'])
    expect(cumulativeIndicatorsOf(day(365), day(1))).toEqual(['UNKNOWN'])
    expect(cumulativeIndicatorsOf(null, 0)).toEqual(['UNKNOWN'])
  })
})

describe('period reconstruction', () => {
  it('merges overlapping and touching intervals; a renewal / ID change without a gap is one period', () => {
    const p = reconstructPeriods([iv(0, 100, { subscriptionId: 'a' }), iv(100, 200, { subscriptionId: 'b' }), iv(150, 300, { subscriptionId: 'c', accessType: 'GIFT' })])
    expect(p).toHaveLength(1)
    expect(p[0]).toMatchObject({ startMs: 0, endMs: 300, subscriptionIds: ['a', 'b', 'c'], accessTypes: ['PAID', 'GIFT'] })
  })
  it('any real pause (even one minute) starts a new period', () => {
    expect(reconstructPeriods([iv(0, day(10)), iv(day(10) + 60_000, day(20))])).toHaveLength(2)
  })
  it('end reason = the interval ending last; conflicting reasons at the same instant → confirmed one or UNKNOWN', () => {
    const [a] = reconstructPeriods([iv(0, 300, { endReason: 'NO_BALANCE' }), iv(0, 200, { endReason: 'USER_CANCELLED' })])
    expect(a.endReason).toBe('NO_BALANCE')
    const [b] = reconstructPeriods([
      iv(0, 300, { endReason: 'NO_BALANCE', endReasonConfirmed: false }),
      iv(10, 300, { endReason: 'ADMIN_DEACTIVATED', endReasonConfirmed: true }),
    ])
    expect(b.endReason).toBe('ADMIN_DEACTIVATED')
    const [c] = reconstructPeriods([
      iv(0, 300, { endReason: 'NO_BALANCE', endReasonConfirmed: false }),
      iv(10, 300, { endReason: 'ADMIN_DEACTIVATED', endReasonConfirmed: false }),
    ])
    expect(c.endReason).toBe('UNKNOWN')
  })
  it('an open interval keeps the period open', () => {
    const [p] = reconstructPeriods([iv(0, 100), iv(50, null)])
    expect(p.endMs).toBeNull()
    expect(p.endReason).toBeNull()
  })
})

describe('history coverage', () => {
  it('COMPLETE only from registration, without gaps, up to the cutoff', () => {
    expect(evaluateCoverage(completeCov, REG, CUTOFF).completeness).toBe('COMPLETE')
    expect(evaluateCoverage({ ...completeCov, coverageFromMs: REG + 1 }, REG, CUTOFF).completeness).toBe('PARTIAL')
    expect(evaluateCoverage({ ...completeCov, missingIntervals: [{ fromMs: REG + 5, toMs: REG + 10 }] }, REG, CUTOFF).completeness).toBe('PARTIAL')
    expect(evaluateCoverage({ ...completeCov, coverageThroughMs: CUTOFF - 1 }, REG, CUTOFF).completeness).toBe('PARTIAL')
    expect(evaluateCoverage({ completeness: 'UNKNOWN', coverageFromMs: null }, REG, CUTOFF).completeness).toBe('UNKNOWN')
  })
  it('a gap that starts after the cutoff does not matter at that as-of date', () => {
    expect(evaluateCoverage({ ...completeCov, missingIntervals: [{ fromMs: CUTOFF, toMs: CUTOFF + day(5) }] }, REG, CUTOFF).completeness).toBe('COMPLETE')
  })
})

describe('user lifecycle', () => {
  it('access status comes from access history — a failed charge does not end access (grace)', () => {
    const r = life(
      [iv(CUTOFF - day(40), CUTOFF - day(5), { endReason: null }), iv(CUTOFF - day(5), null, { grace: true })],
      completeCov,
      [{ status: 'FAILED', chargedAtMs: CUTOFF - day(5), subscriptionId: 's1' }],
    )
    expect(r.accessStatus).toBe('ACTIVE')
    expect(r.billingStatus).toBe('PAYMENT_FAILED')
    expect(r.observedPeriodCount).toBe(1)
  })
  it('a successful charge without an access interval is not activity', () => {
    const r = life([], completeCov, [{ status: 'SUCCESS', chargedAtMs: CUTOFF - day(3), subscriptionId: 's1' }])
    expect(r.accessStatus).toBe('INACTIVE')
    expect(r.lifecycleSegment).toBe('NEVER_SUBSCRIBED')
    expect(r.billingStatus).toBe('PAID')
  })
  it('never used + COMPLETE → NEVER_SUBSCRIBED; never used + PARTIAL → UNKNOWN', () => {
    expect(life([]).lifecycleSegment).toBe('NEVER_SUBSCRIBED')
    expect(life([], { ...completeCov, coverageFromMs: REG + day(10) }).lifecycleSegment).toBe('UNKNOWN')
    expect(segmentOf('UNKNOWN', 0, true)).toBe('UNKNOWN')
  })
  it('subscribed but never active (the money never taken) → NEVER_PAID, not NEVER_SUBSCRIBED', () => {
    expect(segmentOf('INACTIVE', 0, true, true)).toBe('NEVER_PAID')
    expect(segmentOf('INACTIVE', 0, true, false)).toBe('NEVER_SUBSCRIBED')
    expect(segmentOf('INACTIVE', 1, true, true)).toBe('FORMER')
  })
  it('unknown cutoff instant without an observed open interval → UNKNOWN status', () => {
    const r = life([iv(REG + day(10), REG + day(20))], { ...completeCov, coverageThroughMs: CUTOFF - day(30) })
    expect(r.accessStatus).toBe('UNKNOWN')
    expect(r.lifecycleSegment).toBe('UNKNOWN')
  })
  it('FORMER with exact numbers; returning active needs an observed end before the new period', () => {
    const former = life([iv(CUTOFF - day(100), CUTOFF - day(70)), iv(CUTOFF - day(50), CUTOFF - day(10))])
    expect(former).toMatchObject({ lifecycleSegment: 'FORMER', subscriptionPeriodCount: 2, completedPeriodCount: 2, timeSinceStopMs: day(10), lastDeactivationReason: 'USER_CANCELLED' })
    expect(former.lastCompletedPeriodDurationMs).toBe(day(40))
    expect(former.firstPeriodDurationMs).toBe(day(30))
    expect(former.totalActiveDurationMs).toBe(day(70))

    const returning = life([iv(CUTOFF - day(100), CUTOFF - day(70)), iv(CUTOFF - day(50), null)])
    expect(returning).toMatchObject({ lifecycleSegment: 'ACTIVE', hasConfirmedReactivation: true, currentActiveDurationMs: day(50), timeSinceFirstActivationMs: day(100), lastDeactivationReason: 'USER_CANCELLED' }) // active again: the last stop keeps its reason (bug 6)

    // Two pieces separated only by missing history are not a confirmed re-activation.
    const gap = { fromMs: CUTOFF - day(70), toMs: CUTOFF - day(50) }
    const split = life([iv(CUTOFF - day(100), gap.fromMs, { endReason: null }), iv(gap.toMs, null)], { ...completeCov, missingIntervals: [gap] })
    expect(split.hasConfirmedReactivation).toBe(false)
    expect(split.subscriptionPeriodCount).toBeNull()
    expect(split.currentActiveDurationMs).toBeNull()
    expect(split.timeSinceFirstActivationMs).toBeNull()
    expect(LIFECYCLE_CHARTS.composition.classify(split)).toBe('UNKNOWN')
  })
  it('null ≠ 0: a real zero stays 0, an unknown value is null', () => {
    const r = life([])
    expect(r.successfulChargeCount).toBe(0)
    expect(r.subscriptionPeriodCount).toBe(0)
    expect(r.firstActivatedAt).toBeNull()
    const partial = life([], { ...completeCov, coverageFromMs: REG + day(1) })
    expect(partial.subscriptionPeriodCount).toBeNull()
  })
  it('populations: EVER_PAID needs a PAID interval', () => {
    const trial = life([iv(CUTOFF - day(20), CUTOFF - day(6), { accessType: 'FREE_TRIAL', endReason: 'NO_BALANCE' })])
    expect(trial).toMatchObject({ hasEverPaid: false })
    const converted = life([iv(CUTOFF - day(20), CUTOFF - day(6), { accessType: 'FREE_TRIAL' }), iv(CUTOFF - day(6), null)])
    expect(converted).toMatchObject({ hasEverPaid: true, observedPeriodCount: 1, activeAccessTypes: ['PAID'] })
  })
  it('phone is shown in full (owner decision 04.12.2026)', () => {
    expect(life([]).phone).toBe('994501234567')
  })
})

