import { describe, expect, it } from 'vitest'
import { addDays, calendarDateOf, zonedTimeToUtc } from '../utils/dates'
import { DEMO_CONFIG } from './config'
import { generateDemoDataset, getDemoDataset, hash01 } from './generator'
import { generateSubscriptionHistory } from './history'

/** BUG-18 (user, 18.12.2026): a new day only adds to the base; a past day keeps its numbers. */
const END = DEMO_CONFIG.to
const configTo = (to) => ({ ...DEMO_CONFIG, to, referenceDate: to })
const endIso = zonedTimeToUtc(addDays(END, 1)).toISOString()

/** Everything a base says about the days up to END. */
function pastOf(ds, config) {
  const until = (rows, at) => rows.filter((x) => x[at] < endIso)
  return {
    metrics: ds.dailyMetrics.filter((m) => m.date <= END).map((m) => `${m.date} ${m.metricKey} ${m.value}`),
    users: until(ds.users, 'registeredAt').map((u) => [
      u.userId,
      u.maskedPhone,
      u.platform,
      u.registeredAt,
      u.deletedAt && u.deletedAt < endIso ? u.deletedAt : null,
      u.cardPeriods.filter((p) => p.from <= END).map((p) => [p.from, p.until && p.until <= END ? p.until : null]),
    ]),
    subscriptions: until(ds.subscriptions, 'createdAt'),
    statuses: ds.snapshotsOn(END),
    events: until(ds.subscriptionEvents, 'occurredAt'),
    additions: until(ds.vehicleAdditions, 'addedAt'),
    charges: until(ds.chargeLog, 'chargedAt'),
    autoReports: until(ds.autoReports, 'attemptedAt'),
    history: generateSubscriptionHistory(ds, config),
  }
}

describe('a past day never changes', () => {
  const past = pastOf(getDemoDataset(DEMO_CONFIG), DEMO_CONFIG)

  it.each([1, 14, 75])('%i days later the base says the same about every day up to now', (days) => {
    const config = configTo(addDays(END, days))
    const later = pastOf(generateDemoDataset(config), config)
    // compared part by part as text: a readable failure and far faster than a deep equality
    for (const part of Object.keys(past)) expect(JSON.stringify(later[part]) === JSON.stringify(past[part]), part).toBe(true)
  }, 60_000)

  it('the history before the interval is the same at every moment of today', () => {
    for (const time of ['T01:00:00.000Z', 'T15:00:00.000Z']) {
      const config = { ...DEMO_CONFIG, cutoffAt: `${END}${time}` }
      expect(calendarDateOf(config.cutoffAt)).toBe(END)
      expect(JSON.stringify(generateSubscriptionHistory(getDemoDataset(config), config)) === JSON.stringify(past.history), time).toBe(true)
    }
  })

  it('demo numbers changed → DEMO_CONFIG.version must be raised (the Log marks older cells as köhnə data)', () => {
    // After a wanted change of the numbers: raise the version and write the new pair here.
    expect({ version: DEMO_CONFIG.version, numbers: hash01(past.metrics.join('\n')) }).toEqual({ version: 5, numbers: 0.6168720391578972 })
  })
})
