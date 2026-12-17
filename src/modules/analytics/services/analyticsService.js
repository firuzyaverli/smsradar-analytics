import { CHARGE_STATUSES } from '../registry/enums'
import { isMetricAvailable } from '../registry/metrics'
import { DEMO_CONFIG } from '../mock/config'
import { getDemoDataset, isActivation, isDeactivation } from '../mock/generator'
import {
  commitImport,
  deleteLogCells,
  findImportConflicts,
  readDailyMetrics,
  readDatasetBounds,
  readLogCells,
  saveLogCell,
} from '../storage/db'
import { seriesAvailability } from '../utils/aggregation'
import { calendarDateOf, eachDay, isWithin } from '../utils/dates'
import {
  chargeSummary,
  coverageOf,
  listCharges,
  listSubscriptionEvents,
  listSubscriptionStatuses,
  listSubscriptionUsers,
  listUsers,
  listVehicles,
  listServiceSubscriptions,
  listVehicleSubscriptions,
  statusesOn,
  subscriptionInfo,
  subscriptionSummary,
  userInfo,
  userSummary,
  vehicleSummary,
} from './demoDetail'
import { createAutoReportService, demoAutoReportSource } from './autoReport/service'
import { chargeMethodMonthly, chargeMethodSummary } from './chargeMethods'
import { dashboardMonthly } from './dashboardMonthly'
import { createLifecycleService } from './lifecycle/service'
import { demoLifecycleSource } from './lifecycle/source'

/**
 * Dataset-isolated service (spec §8):
 * - DEMO → deterministic linked mock; IMPORTED → IndexedDB (Excel aggregates only).
 * - MOCK is never a fallback for IMPORTED; IMPORTED never gets synthetic detail rows.
 */

function inRange(iso, from, to) {
  return isWithin(calendarDateOf(iso), from, to)
}

function latestUpdatedAt(rows) {
  let latest = null
  for (const r of rows) if (!latest || r.updatedAt > latest) latest = r.updatedAt
  return latest
}

/** Availability of a set of daily rows over a range: does any day have any non-null value? */
function rangeAvailability(rows, from, to) {
  const daysWithData = new Set(rows.filter((r) => r.value !== null).map((r) => r.date))
  return seriesAvailability(eachDay(from, to).map((date) => ({ date, value: daysWithData.has(date) ? 1 : null })))
}

export function createAnalyticsService(deps) {
  const demoConfig = deps.demoConfig ?? DEMO_CONFIG
  /**
   * The live app (`deps.live`): the DEMO base as of the current moment, to the minute — today
   * holds only what happened so far, and every page reads the same base (user, 10.12.2026).
   */
  const liveMs = () => (deps.live ? Math.floor(deps.now().getTime() / 60_000) * 60_000 : null)
  const liveConfig = () => (deps.live ? { ...demoConfig, cutoffAt: new Date(liveMs()).toISOString() } : demoConfig)
  const demo = () => getDemoDataset(liveConfig())
  const fetchedAt = () => deps.now().toISOString()

  /**
   * Detail list (spec §12): DEMO only; IMPORTED never gets synthetic detail rows.
   * Range outside the DEMO interval → UNAVAILABLE; partly outside → PARTIAL (covered days only).
   */
  const detail = async (q, build, covered = coverageOf(q.from, q.to, demoConfig)) => {
    if (q.dataset !== 'demo' || covered === 'none') return unavailable({ rows: [], total: 0 })
    const ds = demo()
    const data = build(ds)
    const availability = covered === 'partial' ? 'PARTIAL' : data.total === 0 ? 'EMPTY' : 'SUCCESS'
    return { availability, data, generatedAt: ds.generatedAt, fetchedAt: fetchedAt() }
  }

  /**
   * Range summary. A range partly outside the data counts what exists in it, exactly like the detail
   * lists (user, 14.12.2026: the card = the list): PARTIAL + `covered` { from, to } = the days the
   * data covers, for the page to say so.
   */
  const summary = async (q, empty, build) => {
    const covered = coverageOf(q.from, q.to, demoConfig)
    if (q.dataset !== 'demo' || covered === 'none') return unavailable(empty)
    const ds = demo()
    if (covered === 'partial') {
      return { availability: 'PARTIAL', data: build(ds, q), covered: coveredRange(q), generatedAt: ds.generatedAt, fetchedAt: fetchedAt() }
    }
    return { availability: 'SUCCESS', data: build(ds, q), generatedAt: ds.generatedAt, fetchedAt: fetchedAt() }
  }
  /** The days of [from, to] the data has. */
  const coveredRange = (q) => ({ from: q.from < demoConfig.from ? demoConfig.from : q.from, to: q.to > demoConfig.to ? demoConfig.to : q.to })

  const unavailable = (data) => ({
    availability: 'UNAVAILABLE',
    data,
    generatedAt: null,
    fetchedAt: fetchedAt(),
  })

  /**
   * Per-day counts over [from, to] from DEMO detail rows. Days outside the DEMO interval
   * have no data (null) — they are not zero.
   */
  const demoDailyCounts = (
    items,
    at,
    keyOf,
    keys,
    from,
    to,
  ) => {
    const ds = demo()
    const byDay = new Map()
    const empty = () => Object.fromEntries(keys.map((k) => [k, 0]))
    for (const x of items) {
      const d = calendarDateOf(at(x))
      if (!isWithin(d, from, to)) continue
      const k = keyOf(x)
      if (!k) continue
      let row = byDay.get(d)
      if (!row) byDay.set(d, (row = empty()))
      row[k]++
    }
    const data = eachDay(from, to).map((date) => ({
      date,
      counts: isWithin(date, demoConfig.from, demoConfig.to) ? (byDay.get(date) ?? empty()) : null,
    }))
    const availability = seriesAvailability(data.map((d) => ({ date: d.date, value: d.counts ? 1 : null })))
    return {
      availability: availability === 'SUCCESS' && data.every((d) => !d.counts || keys.every((k) => d.counts?.[k] === 0)) ? 'EMPTY' : availability,
      data,
      generatedAt: ds.generatedAt,
      fetchedAt: fetchedAt(),
    }
  }

  // Subscription lifecycle: the same DEMO base (users, status events, charges) as every panel.
  const lifecycle = createLifecycleService({ now: deps.now, source: () => demoLifecycleSource(demoConfig), liveCutoffMs: liveMs })
  // Avto hesabat (one-time reports, not a subscription): the same base's users + report payments.
  const autoReports = createAutoReportService({ now: deps.now, source: () => demoAutoReportSource(liveConfig()) })

  return {
    /** The live app: today's data is as of the current minute (see liveMomentLabel). */
    isLive: Boolean(deps.live),
    ...lifecycle,
    ...autoReports,

    async getSubscriptionStatusDistribution({ dataset, date, service }) {
      if (dataset !== 'demo' || !isWithin(date, demoConfig.from, demoConfig.to)) return unavailable({})
      const ds = demo()
      const counts = {}
      // The same units as every panel: Premium / İmtahan one status per user, no deleted vehicles.
      for (const status of statusesOn(ds, date, service)) counts[status] = (counts[status] ?? 0) + 1
      const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0)
      return { availability: total === 0 ? 'EMPTY' : 'SUCCESS', data: counts, generatedAt: ds.generatedAt, fetchedAt: fetchedAt() }
    },

    async getSubscriptionEventSeries({ dataset, from, to, service }) {
      if (dataset !== 'demo') return unavailable([])
      return demoDailyCounts(
        demo().subscriptionEvents.filter((e) => e.service === service),
        (e) => e.occurredAt,
        (e) => (isActivation(e) ? 'activation' : isDeactivation(e) ? 'deactivation' : null),
        ['activation', 'deactivation'],
        from,
        to,
      )
    },

    /**
     * Ümumi panel monthly charts: the last 12 months up to `to` (its month runs up to it), per
     * month the events IN that month (see dashboardMonthly.js). DEMO only: Excel has no events.
     * A `to` after the data's last day is cut there (PARTIAL; `data.to` = the day used); before
     * the data's first day → UNAVAILABLE.
     */
    async getDashboardMonthly({ dataset, to }) {
      if (dataset !== 'demo' || to < demoConfig.from) return unavailable(null)
      const ds = demo()
      const last = to > demoConfig.to ? demoConfig.to : to
      return { availability: last === to ? 'SUCCESS' : 'PARTIAL', data: dashboardMonthly(ds, last), generatedAt: ds.generatedAt, fetchedAt: fetchedAt() }
    },

    async getChargeStatusSeries({ dataset, from, to }) {
      if (dataset !== 'demo') return unavailable([])
      return demoDailyCounts(demo().charges, (c) => c.chargedAt, (c) => c.status, CHARGE_STATUSES, from, to)
    },

    async getDailyMetrics({ dataset, from, to, metricKeys }) {
      const keys = metricKeys ? new Set(metricKeys) : null
      let rows
      if (dataset === 'demo') {
        rows = demo().dailyMetrics.filter((m) => isWithin(m.date, from, to))
      } else {
        rows = await readDailyMetrics(await deps.getDb(), 'imported', from, to)
      }
      rows = rows.filter((m) => (!keys || keys.has(m.metricKey)) && isMetricAvailable(m.metricKey, dataset))
      return {
        availability: rangeAvailability(rows, from, to),
        data: rows,
        generatedAt: latestUpdatedAt(rows),
        fetchedAt: fetchedAt(),
      }
    },

    getUserRegistrations: (q) => detail(q, (ds) => listUsers(ds, q)),
    getVehicleAdditions: (q) => detail(q, (ds) => listVehicles(ds, q)),
    getSubscriptionStatuses: (q) =>
      // The status view is a snapshot of the last day: only `to` has to be covered.
      detail(q, (ds) => listSubscriptionStatuses(ds, q), isWithin(q.to, demoConfig.from, demoConfig.to) ? 'full' : 'none'),
    getSubscriptionUsers: (q) =>
      detail(q, (ds) => listSubscriptionUsers(ds, q), isWithin(q.to, demoConfig.from, demoConfig.to) ? 'full' : 'none'),
    getVehicleSubscriptions: (q) =>
      detail(q, (ds) => listVehicleSubscriptions(ds, q), isWithin(q.to, demoConfig.from, demoConfig.to) ? 'full' : 'none'),
    /** Vəsiqələr tab: one row per license subscription on `to` (= the cards' unit), deleted ones too. */
    getLicenseSubscriptions: (q) =>
      detail(q, (ds) => listServiceSubscriptions(ds, { ...q, service: 'LICENSES' }), isWithin(q.to, demoConfig.from, demoConfig.to) ? 'full' : 'none'),
    getSubscriptionEvents: (q) => detail(q, (ds) => listSubscriptionEvents(ds, q)),
    getChargeAttempts: (q) => detail(q, (ds) => listCharges(ds, q)),

    getUserSummary: (q) => summary(q, { total: null, android: null, ios: null, other: null }, (ds, cq) => userSummary(ds, cq)),
    getVehicleSummary: (q) => summary(q, { additions: null, uniqueUsers: null, uniqueVehicles: null }, (ds, cq) => vehicleSummary(ds, cq)),
    getChargeSummary: (q) =>
      summary(q, { attempts: null, successful: null, failed: null, uniqueSuccessfulSubscriptions: null }, (ds, cq) => chargeSummary(ds, cq)),
    /** Charge analitikası: successful payments by money source (+ the paying users) over [from, to]. */
    getChargeMethodSummary: (q) => summary(q, null, (ds, cq) => chargeMethodSummary(ds, cq)),
    /** Charge analitikası: successful payments by money source, the last 12 months up to `to`. */
    getChargeMethodMonthly: (q) => summary({ ...q, from: q.to }, null, (ds) => chargeMethodMonthly(ds, q)),

    async getSubscriptionSummary(q) {
      const covered = coverageOf(q.from, q.to, demoConfig)
      const snapshotCovered = isWithin(q.to, demoConfig.from, demoConfig.to)
      const empty = {
        total: null,
        active: null,
        noBalance: null,
        deleted: null,
        inactive: null,
        created: null,
        deletions: null,
        deletionsFromActive: null,
        deletionsFromNoBalance: null,
        activated: null,
        deactivated: null,
      }
      if (q.dataset !== 'demo' || covered === 'none') return unavailable(empty)
      const ds = demo()
      // partly outside the data: what exists in the range, like the list (user, 14.12.2026)
      return {
        availability: covered === 'full' ? 'SUCCESS' : 'PARTIAL',
        ...(covered === 'full' ? {} : { covered: coveredRange(q) }),
        data: subscriptionSummary(ds, q, 'full', snapshotCovered),
        generatedAt: ds.generatedAt,
        fetchedAt: fetchedAt(),
      }
    },

    /**
     * Log cells; a DEMO cell Set from another data version (or before versions were kept) is
     * `stale`: the demo numbers changed since, so it no longer matches the panels. It is kept and
     * marked, never deleted (user, 10.12.2026).
     */
    listLogCells: async (dataset) =>
      (await readLogCells(await deps.getDb(), dataset)).map((c) => (dataset === 'demo' && c.dataVersion !== demoConfig.version ? { ...c, stale: true } : c)),
    saveLogCell: async (cell) => saveLogCell(await deps.getDb(), cell.datasetId === 'demo' ? { ...cell, dataVersion: demoConfig.version } : cell),
    deleteLogCells: async ({ dataset, ...match }) => deleteLogCells(await deps.getDb(), dataset, match),

    async getUserInfo({ dataset, userId, asOf }) {
      if (dataset !== 'demo') return unavailable(null)
      const ds = demo()
      const data = userInfo(ds, userId, asOf)
      return { availability: data ? 'SUCCESS' : 'EMPTY', data, generatedAt: ds.generatedAt, fetchedAt: fetchedAt() }
    },

    async getSubscriptionInfo(q) {
      if (q.dataset !== 'demo') return unavailable(null)
      const ds = demo()
      const data = subscriptionInfo(ds, q)
      return { availability: data ? 'SUCCESS' : 'EMPTY', data, generatedAt: ds.generatedAt, fetchedAt: fetchedAt() }
    },

    async importDailyMetrics(rows, { policy, overrides }) {
      return commitImport(await deps.getDb(), rows, overrides ? { policy, overrides } : policy, deps.now())
    },

    async previewImportConflicts(rows) {
      return findImportConflicts(await deps.getDb(), rows)
    },

    async getUniqueIntervalCounts({ dataset, from, to }) {
      if (dataset !== 'demo') return { availability: 'UNAVAILABLE', data: {}, generatedAt: null, fetchedAt: fetchedAt() }
      const ds = demo()
      const covered = isWithin(from, demoConfig.from, demoConfig.to) && isWithin(to, demoConfig.from, demoConfig.to)
      const keys = ['unique_vehicle_users', 'unique_vehicles_added', 'unique_charged_subscriptions']
      if (!covered) {
        return { availability: 'PARTIAL', data: Object.fromEntries(keys.map((k) => [k, null])), generatedAt: ds.generatedAt, fetchedAt: fetchedAt() }
      }
      const adds = ds.vehicleAdditions.filter((a) => inRange(a.addedAt, from, to))
      const paid = ds.charges.filter((c) => c.status === 'SUCCESS' && inRange(c.chargedAt, from, to))
      return {
        availability: 'SUCCESS',
        data: {
          unique_vehicle_users: new Set(adds.map((a) => a.userId)).size,
          unique_vehicles_added: new Set(adds.map((a) => a.vehicleId)).size,
          unique_charged_subscriptions: new Set(paid.map((c) => c.subscriptionId)).size,
        },
        generatedAt: ds.generatedAt,
        fetchedAt: fetchedAt(),
      }
    },

    async getDatasetBounds(dataset) {
      if (dataset === 'demo') return { first: demoConfig.from, last: demoConfig.to }
      return readDatasetBounds(await deps.getDb(), 'imported')
    },
  }
}
