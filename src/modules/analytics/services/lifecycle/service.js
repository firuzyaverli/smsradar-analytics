import { DEMO_CONFIG } from '../../mock/config'
import {
  COMPLETED_DURATION_MODES,
  countChart,
  END_REASON_LABELS,
  existsAtAsOf,
  inPopulation,
  LIFECYCLE_CARDS,
  lifecycleCardById,
  LIFECYCLE_CHARTS,
  LIFECYCLE_DATASET,
  LIFECYCLE_METRIC_VERSION,
  deactivatedButBackIn,
  deletedNotActiveIn,
  monthEventsOf,
  movementMonthsOf,
  POPULATIONS,
  HISTORY_CARDS,
  SUBSCRIBED_CARD,
  SUBSCRIBED_PARTS,
  previousMonth,
  rowInCategory,
  TENURE_MODES,
} from '../../registry/lifecycleMetrics'
import { addDays, isWithin } from '../../utils/dates'
import { matchesFullPhone } from '../detailQueries'
import { asOfCutoffMs } from './periods'
import { computeLifecycles } from './lifecycle'
import { demoLifecycleSource, LIFECYCLE_SERVICES, LIFECYCLE_UNITS } from './source'

/**
 * Subscription lifecycle service (spec v2.2 PART 3 §3, plan §8). Computed from the same base as
 * every other panel (`demo`: its users, subscription status events and charges — source.js).
 * The Excel import has no subscription history, so it (and any other dataset) is UNAVAILABLE —
 * never a demo fallback. Aggregation, filtering and pagination live here so a backend can
 * replace it.
 */

export const LIFECYCLE_EXPORT_LIMIT = 100_000

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Is the query computable? Returns a reason string when it is not. */
function lifecycleQueryError(q, ds) {
  if (q.dataset !== LIFECYCLE_DATASET) return 'DATASET'
  if (!LIFECYCLE_SERVICES.includes(q.service)) return 'SERVICE'
  if (typeof q.asOf !== 'string' || !DATE_RE.test(q.asOf) || !isWithin(q.asOf, ds.historyFrom, ds.referenceDate)) return 'AS_OF'
  if (q.population !== undefined && !POPULATIONS.includes(q.population)) return 'POPULATION'
  return null
}

const END_REASON_IDS = Object.keys(END_REASON_LABELS)

const SORTABLE = new Set(['userId', 'registeredAt', 'firstActivatedAt', 'lastActivatedAt', 'lastDeactivatedAt', 'observedPeriodCount', 'successfulChargeCount'])

/** Row as listed in the drawer / export (no internal period objects). */
function listRow(r) {
  const { periods: _periods, cutoffMs: _cutoff, openSpans: _open, ...rest } = r
  return rest
}

/**
 * `source()` = the lifecycle input (source.js); default: the DEMO base. `liveCutoffMs()` (the live
 * app): the current moment — an as-of date of today counts only what happened before it, like
 * every panel (user, 10.12.2026); the source itself is the whole day, cut by the cutoff.
 */
/**
 * Caches shared by every service instance: the live app makes a new service each minute (one
 * moment for the whole app); rows are keyed by their cutoff, so an earlier minute or a past as-of
 * stays cached instead of being recomputed (bug 9). Results are cached per rows.
 */
const rowCaches = new WeakMap() // per source
const results = new WeakMap() // per rows

export function createLifecycleService({ now, source = () => demoLifecycleSource(DEMO_CONFIG), liveCutoffMs = () => null }) {
  const fetchedAt = () => now().toISOString()
  const cutoffOf = (asOf) => Math.min(asOfCutoffMs(asOf), liveCutoffMs() ?? Infinity)
  /**
   * When the data was last updated ("Son yenilənmə"): in the live app the current moment for every
   * as-of date — a past as-of never shows a future time (bug 3, 10.12.2026); else the source's time.
   */
  const generatedAtOf = (ds) => {
    const live = liveCutoffMs()
    return live === null ? ds.generatedAt : new Date(live).toISOString()
  }

  const unavailable = (data, reason) => ({ availability: 'UNAVAILABLE', reason, data, generatedAt: null, fetchedAt: fetchedAt() })

  /** Lifecycle rows of one service at as-of — memoized (refresh never regenerates). */
  const rowsOf = (service, asOf) => {
    const ds = source()
    let rowCache = rowCaches.get(ds)
    if (!rowCache) rowCaches.set(ds, (rowCache = new Map()))
    const cutoffMs = cutoffOf(asOf)
    const key = [service, asOf, cutoffMs, LIFECYCLE_METRIC_VERSION].join('|')
    let rows = rowCache.get(key)
    if (!rows) {
      rows = computeLifecycles(ds, service, asOf, LIFECYCLE_UNITS[service], cutoffMs)
      rowCache.set(key, rows)
      if (rowCache.size > 16) rowCache.delete(rowCache.keys().next().value)
    }
    return { ds, rows }
  }

  const memoOf = (rows, key, compute) => {
    let byKey = results.get(rows)
    if (!byKey) results.set(rows, (byKey = new Map()))
    if (!byKey.has(key)) byKey.set(key, compute())
    return byKey.get(key)
  }

  /**
   * Runs `build(populationRows, ds)`; EMPTY when the population has no rows. The as-of state
   * (cards, trees, as-of charts) leaves out what no longer exists — Avtomobillər: a vehicle deleted
   * by the as-of date (existsAtAsOf). Month charts (`byMonth`) keep it: in the months it existed
   * it counts, like the Ümumi panel's month-end values.
   */
  const run = async (q, empty, build, byMonth = false, memoKey = null) => {
    const reason = lifecycleQueryError(q, source())
    if (reason) return unavailable(empty, reason)
    const population = q.population ?? 'ALL'
    const { ds, rows } = rowsOf(q.service, q.asOf)
    const pop = rows.filter((r) => inPopulation(r, population) && (byMonth || existsAtAsOf(r)))
    const data = memoKey ? memoOf(rows, `${memoKey}|${population}`, () => build(pop, population, ds)) : build(pop, population, ds)
    return { availability: pop.length === 0 ? 'EMPTY' : 'SUCCESS', data, generatedAt: generatedAtOf(ds), fetchedAt: fetchedAt() }
  }

  /** A month-by-month chart (its mode is a month): counts what existed in that month. */
  const isMonthChart = (c) => Boolean(c && (c.monthFlow || c.id === 'monthly'))

  const chart = (id, modeKey, modes) => (q) =>
    run(q, null, (pop) => {
      const c = LIFECYCLE_CHARTS[id]
      const mode = modes ? (modes.includes(q[modeKey]) ? q[modeKey] : c.defaultMode) : undefined
      return { ...(mode ? { mode } : {}), ...countChart(c, pop, mode) }
    })

  return {
    /**
     * Six cards (PART 2 §3) + the population total with its segment breakdown.
     * neverSubscribed is NOT_APPLICABLE outside the ALL population.
     */
    getLifecycleSummary: (q) =>
      run(q, null, (all, population, ds) => {
        const pop = all
        // segments = chart 2 buckets: the total's breakdown (active / former / never subscribed / unknown).
        const segments = Object.fromEntries(countChart(LIFECYCLE_CHARTS.userBase, pop).buckets.map((b) => [b.id, b.count]))
        // Aktiv + Balans yoxdur (Gözləmədə too) at the cutoff = the panels' Aktiv + Balans yoxdur.
        const open = { total: pop.filter((r) => r.openSpans.some((s) => s.endMs === null)).length }
        const out = { population, total: pop.length, segments, open, cards: {} }
        // Every tab (user, 09.12.2026): who subscribed and their last status (Aktiv / Balans yoxdur /
        // Deaktiv; parts sum to total) = the Ümumi panel's card; and the history tree's parts.
        const count = (p) => pop.reduce((n, r) => n + (p(r) ? 1 : 0), 0)
        out.subscribed = {
          total: count(SUBSCRIBED_CARD.predicate),
          parts: Object.fromEntries(SUBSCRIBED_PARTS.map((p) => [p.id, count(p.predicate)])),
        }
        for (const c of HISTORY_CARDS) out.cards[c.id] = { availability: 'SUCCESS', value: count(c.predicate) }
        // Avtomobillər / Vəsiqələr (user, 10.12.2026): like Premium, from all users — the same
        // Ümumi istifadəçilər; with a subscription = the owners of the rows above (Avtomobillər: of
        // an existing vehicle), the rest have none.
        if (LIFECYCLE_UNITS[q.service] === 'SUBSCRIPTION') {
          const cutoffMs = cutoffOf(q.asOf)
          const users = ds.users.reduce((n, u) => n + (u.registeredAtMs < cutoffMs ? 1 : 0), 0)
          const owners = new Set(pop.map((r) => r.userId)).size
          out.users = { total: users, owners, none: users - owners }
        }
        for (const card of LIFECYCLE_CARDS) {
          if (card.applicable && !card.applicable(population)) {
            out.cards[card.id] = { availability: 'NOT_APPLICABLE', value: null }
            continue
          }
          out.cards[card.id] = { availability: 'SUCCESS', value: pop.reduce((n, r) => n + (card.predicate(r) ? 1 : 0), 0) }
        }
        return out
      }, false, 'summary'),
    getActiveSubscriberTenure: (q) => chart('tenure', 'tenureMode', TENURE_MODES)(q),
    getCumulativeActivationMetrics: chart('cumulative'),
    getUserBaseDistribution: chart('userBase'),
    getFormerSubscriberFrequency: chart('frequency'),
    getSubscriptionDurationDistribution: (q) => chart('completedDuration', 'completedDurationMode', COMPLETED_DURATION_MODES)(q),
    getChurnRecencyDistribution: chart('churnRecency'),
    getDeactivationReasonDistribution: chart('deactivationReason'),
    getActiveSubscriberComposition: chart('composition'),

    /**
     * A month-flow chart (registry `monthFlow`) over the last 12 calendar months up to the as-of
     * date: per month, how many users had each event category IN that month (the as-of month runs
     * up to the as-of date), plus the users active at the month's end and at its start (=
     * previous month's end). Drill-down = getLifecycleUsers({ chartId, categoryId, mode: month });
     * active at the end = chartId 'monthly', categoryId 'ACTIVE_END'.
     */
    getChartTrend: (q) => {
      const c = LIFECYCLE_CHARTS[q.chartId]
      if (!c?.monthFlow) return Promise.resolve(unavailable(null, 'CHART'))
      return run(q, null, (pop) => {
        // = countChart(monthly).ACTIVE_END, counted directly (no category lists per user and month)
        const activeAt = (month) => pop.reduce((n, r) => n + (monthEventsOf(r, month).activeEnd ? 1 : 0), 0)
        const months = movementMonthsOf(q.asOf, source().historyFrom)
        // The as-of month is cut at the as-of date unless that is its last day.
        const isPartial = (month) => month === q.asOf.slice(0, 7) && addDays(q.asOf, 1).slice(0, 7) === month
        let activeStart = months.length ? activeAt(previousMonth(months[0])) : 0
        return {
          months: months.map((month) => {
            const m = { month, buckets: countChart(c, pop, month).buckets, activeEnd: activeAt(month), activeStart, partial: isPartial(month) }
            // Aylıq hərəkət: deleted / deactivated while not Aktiv (getSubscriptionSummary "Balans yoxdur ikən")
            if (q.chartId === 'monthlyFlow') {
              m.deletedNotActive = pop.reduce((n, r) => n + (deletedNotActiveIn(r, month) ? 1 : 0), 0)
              // deactivated from Aktiv but Aktiv again at the month's end (not in "Deaktiv olan")
              m.deactivatedBack = pop.reduce((n, r) => n + (deactivatedButBackIn(r, month) ? 1 : 0), 0)
            }
            activeStart = m.activeEnd
            return m
          }),
        }
      }, true, `trend|${q.chartId}`)
    },

    /**
     * Last 12 calendar months up to the as-of date (the current month is partial): per month the
     * users who registered, activated (new / returning), stopped (+ `stopReasons`, summing to
     * STOPPED), were active at its end and at its start (= previous month's end). Each count
     * equals getLifecycleUsers({ chartId: 'monthly', categoryId, mode: month }).
     */
    getMonthlyMovement: (q) =>
      run(q, null, (pop) => {
        const c = LIFECYCLE_CHARTS.monthly
        const months = movementMonthsOf(q.asOf, source().historyFrom)
        const counts = (month) => Object.fromEntries(countChart(c, pop, month).buckets.map((b) => [b.id, b.count]))
        const stopReasons = (month) =>
          Object.fromEntries(
            countChart(LIFECYCLE_CHARTS.monthlyFlow, pop, month)
              .buckets.filter((b) => END_REASON_IDS.includes(b.id) && b.count > 0)
              .map((b) => [b.id, b.count]),
          )
        let activeStart = months.length ? counts(previousMonth(months[0])).ACTIVE_END : 0
        return {
          months: months.map((month) => {
            const m = { month, ...counts(month), stopReasons: stopReasons(month), activeStart }
            activeStart = m.ACTIVE_END
            return m
          }),
        }
      }, true),

    /**
     * Drill-down rows of a card (`cardId`) or a chart bucket (`chartId` + `categoryId` + `mode`),
     * through the same predicates as the counts. search = userId / phone substring.
     */
    getLifecycleUsers: (q) =>
      run(q, { rows: [], total: 0 }, (pop) => {
        let rows = pop
        if (q.cardId) {
          const card = lifecycleCardById(q.cardId)
          rows = card ? rows.filter(card.predicate) : []
        } else if (q.chartId) {
          const c = LIFECYCLE_CHARTS[q.chartId]
          rows = c ? rows.filter((r) => rowInCategory(c, r, q.categoryId, q.mode ?? c.defaultMode)) : []
        }
        const term = (q.search ?? '').trim()
        const lower = term.toLowerCase()
        // User ID, phone; for car / license rows also the subscription ID and its plate / document.
        if (term)
          rows = rows.filter(
            (r) =>
              r.userId.includes(term) ||
              matchesFullPhone(r.phone, term) ||
              Boolean(r.subscriptionId?.includes(term)) ||
              Boolean(r.subscriptionDisplay?.toLowerCase().includes(lower)),
          )
        if (q.sort && SORTABLE.has(q.sort.key)) {
          const dir = q.sort.dir === 'desc' ? -1 : 1
          const k = q.sort.key
          rows = [...rows].sort((a, b) => {
            if (a[k] === b[k]) return a.rowId.localeCompare(b.rowId)
            if (a[k] === null) return 1
            if (b[k] === null) return -1
            return (a[k] < b[k] ? -1 : 1) * dir
          })
        }
        const total = rows.length
        const limit = Math.min(q.limit ?? 50, LIFECYCLE_EXPORT_LIMIT + 1)
        const offset = q.offset ?? 0
        return { rows: rows.slice(offset, offset + limit).map(listRow), total }
      }, isMonthChart(LIFECYCLE_CHARTS[q.chartId])),

    /**
     * One row's periods, pauses, charges and coverage up to the as-of cutoff (Info / timeline).
     * `rowId` = a user ID (Premium / İmtahan) or a car / license subscription ID; `userId` still
     * works for Premium / İmtahan.
     */
    async getUserSubscriptionTimeline(q) {
      const reason = lifecycleQueryError(q, source())
      if (reason) return unavailable(null, reason)
      const { ds, rows } = rowsOf(q.service, q.asOf)
      const id = q.rowId ?? q.userId
      const row = rows.find((r) => r.rowId === id)
      if (!row) return { availability: 'EMPTY', data: null, generatedAt: generatedAtOf(ds), fetchedAt: fetchedAt() }
      const cutoffMs = cutoffOf(q.asOf)
      const iso = (ms) => (ms === null ? null : new Date(ms).toISOString())
      const periods = row.periods.map((p) => ({
        periodId: p.periodId,
        startedAt: iso(p.startMs),
        endedAt: iso(p.endMs),
        accessTypes: p.accessTypes,
        subscriptionIds: p.subscriptionIds,
        endReason: p.endReason,
        timestampPrecision: p.timestampPrecision,
        intervals: p.intervals.map((i) => ({
          subscriptionId: i.subscriptionId,
          startedAt: iso(i.startMs),
          endedAt: iso(i.endMs),
          accessType: i.accessType,
          endReason: i.endReason,
          grace: Boolean(i.grace),
        })),
      }))
      const pauses = row.periods.slice(1).map((p, n) => ({ from: iso(row.periods[n].endMs), to: iso(p.startMs) }))
      const charges = (row.subscriptionId ? ds.subscriptionHistoryOf(row.subscriptionId) : ds.historyOf(row.userId, q.service)).charges
        .filter((c) => c.chargedAtMs < cutoffMs)
        .map((c) => ({ transactionId: c.transactionId, subscriptionId: c.subscriptionId, chargedAt: iso(c.chargedAtMs), status: c.status, amount: c.amount ?? null, errorCode: c.errorCode ?? null }))
      return {
        availability: 'SUCCESS',
        data: { lifecycle: listRow(row), periods, pauses, charges },
        generatedAt: generatedAtOf(ds),
        fetchedAt: fetchedAt(),
      }
    },
  }
}
