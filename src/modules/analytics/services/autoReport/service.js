import { demoHistoryFrom, fullPhoneOf, getDemoDataset } from '../../mock/generator'
import {
  ALL_ATTEMPTS,
  attemptInCategory,
  AUTO_REPORT_CARDS,
  AUTO_REPORT_CATEGORIES,
  AUTO_REPORT_CHARTS,
  autoReportCardById,
} from '../../registry/autoReportMetrics'
import { LIFECYCLE_DATASET, movementMonthsOf } from '../../registry/lifecycleMetrics'
import { addDays, calendarDateOf, eachDay, isWithin } from '../../utils/dates'
import { matchesFullPhone } from '../detailQueries'
import { asOfCutoffMs } from '../lifecycle/periods'

/**
 * Avto hesabat service (Abunəlik analitikası → "Avto hesabat" tab). Computed from the same base
 * as every panel (`demo`): its users and their report payment attempts. Everything is "up to the
 * as-of date" (its end, Asia/Baku). A backend can replace this module method by method — the
 * shapes are in docs/analytics/PROJECT_STATE.md §11.
 *
 * Input (source()): { reports: [{ transactionId, userId, package, amount, plate, method, status,
 * errorCode?, errorMessage?, attemptedAt }], users: Map(userId → { phone, maskedPhone,
 * registeredAt }), historyFrom, referenceDate, generatedAt }.
 */

export const AUTO_REPORT_EXPORT_LIMIT = 100_000

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MONTH_RE = /^\d{4}-\d{2}$/

const ATTEMPT_SORT = new Set(['attemptedAt', 'userId', 'transactionId'])
const USER_SORT = new Set(['userId', 'registeredAt', 'sold', 'failed', 'firstSoldAt', 'lastSoldAt', 'lastAttemptAt'])

const sourceCache = new WeakMap()

/** The DEMO base as the service input (memoized per dataset object). */
export function demoAutoReportSource(config) {
  const ds = getDemoDataset(config)
  let src = sourceCache.get(ds)
  if (!src) {
    src = {
      reports: ds.autoReports,
      users: new Map(ds.users.map((u) => [u.userId, { phone: fullPhoneOf(u.userId, u.maskedPhone).replace(/\D/g, ''), maskedPhone: u.maskedPhone, registeredAt: u.registeredAt }])),
      historyFrom: demoHistoryFrom(config),
      referenceDate: config.referenceDate,
      generatedAt: ds.generatedAt,
    }
    sourceCache.set(ds, src)
  }
  return src
}

/** Is an attempt in the period of a chart: the month ('YYYY-MM') or the day ('YYYY-MM-DD')? */
const inPeriod = (row, chartId, mode) => (chartId === 'monthly' ? row.date.slice(0, 7) === mode : row.date === mode)

export function createAutoReportService({ now, source }) {
  const fetchedAt = () => now().toISOString()
  const cache = new Map()

  const unavailable = (data, reason) => ({ availability: 'UNAVAILABLE', reason, data, generatedAt: null, fetchedAt: fetchedAt() })

  const queryError = (q, src) => {
    if (q.dataset !== LIFECYCLE_DATASET) return 'DATASET'
    if (typeof q.asOf !== 'string' || !DATE_RE.test(q.asOf) || !isWithin(q.asOf, src.historyFrom, src.referenceDate)) return 'AS_OF'
    return null
  }

  /** Attempt rows and per-user rows up to the as-of cutoff (memoized per as-of). */
  const stateOf = (asOf) => {
    const src = source()
    let st = cache.get(asOf)
    if (!st || st.src !== src) {
      const cutoff = asOfCutoffMs(asOf)
      const attempts = []
      const byUser = new Map()
      // every registered user (the same base as users_total), with or without an attempt
      const blank = (userId, user) => ({
        rowId: userId,
        userId,
        phone: user?.phone ?? '',
        registeredAt: user?.registeredAt ?? null,
        attempts: 0,
        sold: 0,
        failed: 0,
        soldAzn3: 0,
        soldAzn6: 0,
        failedAzn3: 0,
        failedAzn6: 0,
        firstSoldAt: null,
        lastSoldAt: null,
        lastAttemptAt: null,
      })
      for (const [userId, user] of src.users) if (Date.parse(user.registeredAt) < cutoff) byUser.set(userId, blank(userId, user))
      for (const r of src.reports) {
        if (Date.parse(r.attemptedAt) >= cutoff) continue
        const user = src.users.get(r.userId)
        const row = { rowId: r.transactionId, ...r, phone: user?.phone ?? '', date: calendarDateOf(r.attemptedAt) }
        attempts.push(row)
        let u = byUser.get(r.userId)
        if (!u) byUser.set(r.userId, (u = blank(r.userId, user)))
        u.attempts += 1
        u.lastAttemptAt = r.attemptedAt
        if (r.status === 'SUCCESS') {
          u.sold += 1
          if (r.package === 'AZN_3') u.soldAzn3 += 1
          else u.soldAzn6 += 1
          u.firstSoldAt ??= r.attemptedAt
          u.lastSoldAt = r.attemptedAt
        } else {
          u.failed += 1
          if (r.package === 'AZN_3') u.failedAzn3 += 1
          else u.failedAzn6 += 1
        }
      }
      st = { src, attempts, users: [...byUser.values()] }
      cache.set(asOf, st)
      if (cache.size > 16) cache.delete(cache.keys().next().value)
    }
    return st
  }

  /** Runs `build(state, src)` for a valid query; EMPTY when there is no attempt up to the as-of date. */
  const run = async (q, empty, build) => {
    const src = source()
    const reason = queryError(q, src)
    if (reason) return unavailable(empty, reason)
    const st = stateOf(q.asOf)
    const data = build(st, src)
    return { availability: st.attempts.length === 0 ? 'EMPTY' : 'SUCCESS', data, generatedAt: src.generatedAt, fetchedAt: fetchedAt() }
  }

  /** Counts per chart category of the attempts that pass `keep`. */
  const countsOf = (attempts, keep) => {
    const counts = Object.fromEntries(AUTO_REPORT_CATEGORIES.map((c) => [c.id, 0]))
    for (const r of attempts) if (keep(r)) counts[`${r.status}_${r.package}`] += 1
    return counts
  }

  return {
    /**
     * Cards up to the as-of date: attempt cards (total, success, failed, successAzn3,
     * successAzn6 — total = success + failed, success = 3 AZN + 6 AZN) and user cards (users =
     * every registered user = neverTried + tried; tried = buyers + failedOnly; repeatBuyers ⊂ buyers).
     */
    getAutoReportSummary: (q) =>
      run(q, null, ({ attempts, users }) => ({
        cards: Object.fromEntries(
          AUTO_REPORT_CARDS.map((card) => {
            const rows = card.kind === 'USER' ? users : attempts
            return [card.id, rows.reduce((n, r) => n + (card.predicate(r) ? 1 : 0), 0)]
          }),
        ),
      })),

    /**
     * Last 12 calendar months up to the as-of date (the as-of month runs up to it): per month
     * the attempts IN that month by status × package. Drill-down = getAutoReportRows({ chartId:
     * 'monthly', categoryId, mode: month }).
     */
    getAutoReportMonthly: (q) =>
      run(q, null, ({ attempts }, src) => {
        const months = movementMonthsOf(q.asOf, src.historyFrom)
        const byMonth = new Map(months.map((m) => [m, Object.fromEntries(AUTO_REPORT_CATEGORIES.map((c) => [c.id, 0]))]))
        for (const r of attempts) {
          const counts = byMonth.get(r.date.slice(0, 7))
          if (counts) counts[`${r.status}_${r.package}`] += 1
        }
        const partialMonth = addDays(q.asOf, 1).slice(0, 7) === q.asOf.slice(0, 7) ? q.asOf.slice(0, 7) : null
        return { months: months.map((month) => ({ month, counts: byMonth.get(month), partial: month === partialMonth })) }
      }),

    /**
     * The days of one month (`month`, one of the monthly chart's months; default the as-of month)
     * up to the as-of date: per day the attempts by status × package. Drill-down =
     * getAutoReportRows({ chartId: 'daily', categoryId, mode: day }).
     */
    getAutoReportDaily: (q) =>
      run(q, null, ({ attempts }, src) => {
        const months = movementMonthsOf(q.asOf, src.historyFrom)
        const month = MONTH_RE.test(q.month ?? '') && months.includes(q.month) ? q.month : q.asOf.slice(0, 7)
        const first = `${month}-01` < src.historyFrom ? src.historyFrom : `${month}-01`
        const monthEnd = addDays(`${nextMonth(month)}-01`, -1)
        const last = monthEnd < q.asOf ? monthEnd : q.asOf
        const days = eachDay(first, last)
        const inMonth = attempts.filter((r) => r.date >= first && r.date <= last)
        return { month, months, days: days.map((date) => ({ date, counts: countsOf(inMonth, (r) => r.date === date) })) }
      }),

    /**
     * Drill-down rows: a card (`cardId`) or a chart category (`chartId` 'monthly' | 'daily' +
     * `categoryId` [status × package, a status, or ALL] + `mode` = month / day). Through the same
     * predicates as the counts. `kind` = ATTEMPT (payment attempts) or USER (users).
     * search = user ID / phone / plate / transaction ID substring.
     */
    getAutoReportRows: (q) =>
      run(q, { kind: 'ATTEMPT', rows: [], total: 0 }, ({ attempts, users }) => {
        const card = q.cardId ? autoReportCardById(q.cardId) : null
        const kind = card?.kind ?? 'ATTEMPT'
        let rows
        if (card) rows = (kind === 'USER' ? users : attempts).filter(card.predicate)
        else if (AUTO_REPORT_CHARTS[q.chartId] && q.mode) rows = attempts.filter((r) => inPeriod(r, q.chartId, q.mode) && attemptInCategory(r, q.categoryId ?? ALL_ATTEMPTS))
        else rows = []
        const term = (q.search ?? '').trim()
        if (term) {
          // phone: 0… / 994… / bare digits alike (matchesFullPhone); a plate's digits never match phones
          const upper = term.toUpperCase()
          rows = rows.filter(
            (r) =>
              r.userId.includes(term) ||
              matchesFullPhone(r.phone, term) ||
              Boolean(r.transactionId?.toUpperCase().includes(upper)) ||
              Boolean(r.plate?.toUpperCase().includes(upper)),
          )
        }
        const sortable = kind === 'USER' ? USER_SORT : ATTEMPT_SORT
        const key = q.sort && sortable.has(q.sort.key) ? q.sort.key : kind === 'USER' ? 'userId' : 'attemptedAt'
        const dir = (q.sort && sortable.has(q.sort.key) ? q.sort.dir : kind === 'USER' ? 'asc' : 'desc') === 'desc' ? -1 : 1
        rows = [...rows].sort((a, b) => {
          if (a[key] === b[key]) return a.rowId.localeCompare(b.rowId)
          if (a[key] === null) return 1
          if (b[key] === null) return -1
          return (a[key] < b[key] ? -1 : 1) * dir
        })
        const total = rows.length
        const limit = Math.min(q.limit ?? 50, AUTO_REPORT_EXPORT_LIMIT + 1)
        const offset = q.offset ?? 0
        return { kind, rows: rows.slice(offset, offset + limit).map(({ date: _date, ...r }) => r), total }
      }),
  }
}

/** 'YYYY-MM' → the next month. */
function nextMonth(month) {
  const y = Number(month.slice(0, 4))
  const m = Number(month.slice(5, 7))
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}
