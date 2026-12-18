import { DELETED_STATUSES, fullPhoneOf, isActivation, isDeactivation, isLotteryChance, SINGLE_SUBSCRIPTION_SERVICES } from '../mock/generator'
import { NO_BALANCE_STATUSES, SERVICES, statusMatches, vehicleStatusOf } from '../registry/enums'
import { addDays, calendarDateOf, isWithin, maxDate, minDate } from '../utils/dates'
import { idContains, matchesEventFilters, matchesId, matchesMaskedPhone, matchesPlate, platformRank, serviceRank, sortRows, statusRank } from './detailQueries'

/**
 * DEMO implementation of the detail queries (spec §12). Pure functions over the linked
 * mock dataset; the service wraps them with dataset isolation and availability.
 */

export const DEFAULT_PAGE_SIZE = 20

/** How much of [from, to] the DEMO detail data covers. */
export function coverageOf(from, to, cfg) {
  const lo = maxDate(from, cfg.from)
  const hi = minDate(to, cfg.to)
  if (lo > hi) return 'none'
  return lo === from && hi === to ? 'full' : 'partial'
}

function paginate(rows, page = 1, pageSize = DEFAULT_PAGE_SIZE) {
  const start = (Math.max(1, page) - 1) * pageSize
  return { rows: rows.slice(start, start + pageSize), total: rows.length }
}

const inRange = (iso, from, to) => isWithin(calendarDateOf(iso), from, to)

const indexCache = new WeakMap()
function chanceDaysOf(ds) {
  const out = new Map()
  for (const c of ds.charges) {
    if (!isLotteryChance(c)) continue
    const days = out.get(c.userId)
    if (days) days.push(calendarDateOf(c.chargedAt))
    else out.set(c.userId, [calendarDateOf(c.chargedAt)])
  }
  for (const days of out.values()) days.sort()
  return out
}

/** Avto hesabat: days of every user's sold reports per package (userId → { AZN_3: [...], AZN_6: [...] }), sorted. */
function reportDaysOf(ds) {
  const out = new Map()
  for (const r of ds.autoReports) {
    if (r.status !== 'SUCCESS') continue
    let byPackage = out.get(r.userId)
    if (!byPackage) out.set(r.userId, (byPackage = { AZN_3: [], AZN_6: [] }))
    byPackage[r.package].push(calendarDateOf(r.attemptedAt))
  }
  for (const byPackage of out.values()) for (const days of Object.values(byPackage)) days.sort()
  return out
}

/** Avto hesabat: days of every user's failed payment attempts (userId → sorted days). */
function failedReportDaysOf(ds) {
  const out = new Map()
  for (const r of ds.autoReports) {
    if (r.status === 'SUCCESS') continue
    let days = out.get(r.userId)
    if (!days) out.set(r.userId, (days = []))
    days.push(calendarDateOf(r.attemptedAt))
  }
  for (const days of out.values()) days.sort()
  return out
}

/** Number of sorted days ≤ asOf (binary search). */
function countUpTo(days, asOf) {
  if (!days) return 0
  let lo = 0
  let hi = days.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if ((days[mid] ?? '') <= asOf) lo = mid + 1
    else hi = mid
  }
  return lo
}

function indexes(ds) {
  let ix = indexCache.get(ds)
  if (!ix) {
    ix = {
      userById: new Map(ds.users.map((u) => [u.userId, u])),
      subById: new Map(ds.subscriptions.map((s) => [s.subscriptionId, s])),
      chanceDays: chanceDaysOf(ds),
      reportDays: reportDaysOf(ds),
      failedReportDays: failedReportDaysOf(ds),
      cardsById: new Map(ds.users.map((u) => [u.userId, u.cardPeriods ?? []])),
    }
    indexCache.set(ds, ix)
  }
  return ix
}

function listPage(
  rows,
  q,
  getters,
  defaultSort,
  tiebreak,
) {
  const by = q.sortBy && q.sortBy in getters ? q.sortBy : defaultSort
  const order = q.sortBy && q.sortBy in getters ? (q.sortOrder ?? 'desc') : 'desc'
  return paginate(sortRows(rows, getters[by], order, tiebreak), q.page, q.pageSize)
}

/** The full phone of a row (every list shows the full number — bug 8, 10.12.2026). */
const phoneOf = (r) => fullPhoneOf(r.userId, r.maskedPhone)
/** A page with the full phone added to each row. */
const withPhones = (page) => ({ ...page, rows: page.rows.map((r) => ({ ...r, phone: phoneOf(r) })) })

const textOf = (q) => ({ search: q.search?.trim() ?? '', phone: q.phone?.trim() ?? '' })

// ---- Users ----------------------------------------------------------------------------------

const USER_SORT = {
  registeredAt: (u) => u.registeredAt,
  userId: (u) => u.userId,
  lotteryChances: (u) => String(u.lotteryChances), // digit strings compare numerically
}

/**
 * Subscriptions of one service a filter counts: none = all, OPEN = Aktiv + Balans yoxdur (Gözləmədə
 * included), DEACTIVATED = the deleted ones of a user with no open one, NONE = nothing (never had it),
 * otherwise that status.
 */
const matching = (list, wanted) => {
  if (!wanted) return list
  if (wanted === 'NONE') return []
  if (wanted === 'DEACTIVATED') return list.every(isDeletedStatus) ? list : []
  return list.filter((s) => statusMatches(s, wanted))
}
/** Does a user's list of one service match the filter (NONE = no subscription of it at all)? */
const serviceMatches = (list, wanted) => (wanted === 'NONE' ? list.length === 0 : matching(list, wanted).length > 0)
/** A `statuses` list filter (Abunəliklər: Aktiv + Balans yoxdur; Balans yoxdur includes Gözləmədə). */
const listedStatus = (statuses, status) => !statuses || statuses.some((w) => statusMatches(status, w))

/** Statuses of every user's subscriptions per service on a day (cached per dataset and day). */
const servicesCache = new WeakMap()
function servicesOn(ds, day) {
  let byDay = servicesCache.get(ds)
  if (!byDay) servicesCache.set(ds, (byDay = new Map()))
  let byUser = byDay.get(day)
  if (!byUser) {
    byUser = new Map()
    for (const s of ds.snapshotsOn(day)) {
      // Avtomobillər: a deleted vehicle is gone from the real DB (user, 09.12.2026).
      if (s.service === 'VEHICLES' && isDeletedStatus(s.status)) continue
      let services = byUser.get(s.userId)
      if (!services) byUser.set(s.userId, (services = emptyServices()))
      services[s.service].push(s.status)
    }
    // Premium / İmtahan: one status per user — the last one (the open subscription if there is one).
    for (const services of byUser.values()) {
      for (const service of USER_UNIT_SERVICES) {
        const list = services[service]
        if (list.length < 2) continue
        const open = list.filter((st) => !isDeletedStatus(st))
        services[service] = open.length ? open.slice(0, 1) : list.slice(0, 1)
      }
    }
    if (byDay.size > 8) byDay.clear()
    byDay.set(day, byUser)
  }
  return byUser
}

/**
 * One service's statuses on a day in the panels' units: Premium / İmtahan one per user (the open
 * subscription if there is one), Avtomobillər without deleted vehicles, Vəsiqələr per subscription.
 */
export function statusesOn(ds, day, service) {
  const out = []
  for (const services of servicesOn(ds, day).values()) out.push(...services[service])
  return out
}

/**
 * Loto şansları and Avto hesabat (sold reports per package) are counted up to the list's last
 * day (`to`), like the daily totals.
 */
export function listUsers(ds, q) {
  const { search, phone } = textOf(q)
  const { chanceDays, reportDays, failedReportDays, cardsById } = indexes(ds)
  const services = servicesOn(ds, q.to)
  /** Kart on the day: ADDED = ever added; ACTIVE = a card on; DELETED = added, none on now. */
  const cardMatches = (u, wanted) => {
    if (!u.hasCard) return false
    if (wanted === 'ADDED') return true
    return wanted === 'ACTIVE' ? u.cardActive : !u.cardActive
  }
  // Hesab statusu on the list's last day, like every other column (user, 13.12.2026): a user deleted
  // after that day is still Aktiv there — the Ümumi panel card of a past day = this list.
  const statusOnDay = (u) => (u.deletedOn && u.deletedOn <= q.to ? 'DELETED' : 'ACTIVE')
  const rows = ds.users
    .filter(
      (u) =>
        inRange(u.registeredAt, q.from, q.to) &&
        (!q.platform || u.platform === q.platform) &&
        (!q.accountStatus || statusOnDay(u) === q.accountStatus) &&
        matchesId(u.userId, q.userId) &&
        // the full number, as on Abunəliklər and the analytics (bug 8, 10.12.2026)
        matchesMaskedPhone(fullPhoneOf(u.userId, u.maskedPhone), phone) &&
        (!search || idContains(u.userId, search) || matchesMaskedPhone(fullPhoneOf(u.userId, u.maskedPhone), search)),
    )
    .map(({ cardFrom: _cf, cardUntil: _cu, cardPeriods: _cp, cardFirstAt, ...account }) => ({
      ...account,
      accountStatus: statusOnDay(account),
      phone: fullPhoneOf(account.userId, account.maskedPhone),
      lotteryChances: countUpTo(chanceDays.get(account.userId), q.to),
      autoReports: {
        AZN_3: countUpTo(reportDays.get(account.userId)?.AZN_3, q.to),
        AZN_6: countUpTo(reportDays.get(account.userId)?.AZN_6, q.to),
      },
      // Up to the list's last day: added a card at any time until then (even if removed later).
      hasCard: !!cardFirstAt && cardFirstAt <= q.to,
      // …and whether a card is on that day: the Kart column names it as the filter does (bug 5b, 18.12.2026)
      cardActive: (cardsById.get(account.userId) ?? []).some((p) => p.from <= q.to && (!p.until || p.until > q.to)),
      services: services.get(account.userId) ?? emptyServices(),
    }))
    // A service filter keeps users with at least one subscription it counts (ANY: any status).
    .filter((u) => SERVICES.every((s) => !q.services?.[s] || serviceMatches(u.services[s], q.services[s])))
    .filter((u) => (!q.lottery || u.lotteryChances > 0) && (!q.card || cardMatches(u, q.card)))
    // Avto hesabat package: bought at least one report of it by the day; FAILED_ANY: a failed attempt
    // by the day; FAILED_ONLY: failed attempts and no report bought (= analytics "Cəhd edib, ala bilməyənlər").
    .filter((u) => {
      if (!q.autoReport) return true
      const failed = () => countUpTo(failedReportDays.get(u.userId), q.to) > 0
      if (q.autoReport === 'FAILED_ANY') return failed()
      if (q.autoReport === 'FAILED_ONLY') return failed() && u.autoReports.AZN_3 + u.autoReports.AZN_6 === 0
      return u.autoReports[q.autoReport] > 0
    })
  const page = listPage(rows, q, USER_SORT, 'registeredAt', (u) => u.userId)
  // Sums over ALL filtered rows: Loto şansları, and per service the subscriptions the filter
  // counts — with no other filter these equal the daily totals (Aktiv / Hamısı).
  const sums = {
    lotteryChances: rows.reduce((n, u) => n + u.lotteryChances, 0),
    // Avto hesabat: the reports sold by the day (Log "Avto hesabat — 3 / 6 AZN" = auto_report_azn3 / _azn6).
    autoReportAzn3: rows.reduce((n, u) => n + u.autoReports.AZN_3, 0),
    autoReportAzn6: rows.reduce((n, u) => n + u.autoReports.AZN_6, 0),
  }
  for (const s of SERVICES) sums[s] = rows.reduce((n, u) => n + matching(u.services[s], q.services?.[s]).length, 0)
  return { ...page, sums }
}

export function userSummary(ds, { from, to }) {
  const users = ds.users.filter((u) => inRange(u.registeredAt, from, to))
  const android = users.filter((u) => u.platform === 'ANDROID').length
  const ios = users.filter((u) => u.platform === 'IOS').length
  return { total: users.length, android, ios, other: users.length - android - ios }
}

function statusAt(ds, subscription, date) {
  return { subscription, status: ds.statusOn(subscription.subscriptionId, date), date }
}

export function userInfo(ds, userId, asOf) {
  const { userById } = indexes(ds)
  const user = userById.get(userId)
  const vehicles = ds.vehicleAdditions.filter((v) => v.userId === userId)
  const subs = ds.subscriptions.filter((s) => s.userId === userId)
  if (!user && vehicles.length === 0 && subs.length === 0) return null
  return {
    user: user ? { userId: user.userId, maskedPhone: user.maskedPhone, platform: user.platform, registeredAt: user.registeredAt } : null,
    vehicles: sortRows(vehicles, (v) => v.addedAt, 'desc', (v) => v.eventId),
    subscriptions: subs.map((s) => statusAt(ds, s, asOf)),
  }
}

// ---- Vehicles -------------------------------------------------------------------------------

const VEHICLE_SORT = {
  addedAt: (v) => v.addedAt,
  vehicleId: (v) => v.vehicleId,
  userId: (v) => v.userId,
  status: (v) => statusRank(v.status),
  platform: (v) => platformRank(v.platform),
}


/**
 * Vehicle additions of the range; `status` = the vehicle's status on the range's last day
 * (user, 12.12.2026 — not the status it was added with: a new car always starts unpaid).
 */
export function listVehicles(ds, q) {
  const { search, phone } = textOf(q)
  const plate = q.plate?.trim() ?? ''
  const rows = ds.vehicleAdditions.filter((v) => inRange(v.addedAt, q.from, q.to)).map((v) => ({ ...v, status: vehicleStatusOf(ds.statusOn(v.subscriptionId, q.to)) })).filter(
    (v) =>
      (!q.platform || v.platform === q.platform) &&
      (!q.status || v.status === q.status) &&
      matchesId(v.vehicleId, q.vehicleId) &&
      matchesId(v.userId, q.userId) &&
      (!phone || matchesMaskedPhone(phoneOf(v), phone)) &&
      matchesPlate(v.plate, plate) &&
      (!search ||
        [v.vehicleId, v.userId, v.subscriptionId, v.eventId].some((id) => idContains(id, search)) ||
        matchesMaskedPhone(phoneOf(v), search) ||
        matchesPlate(v.plate, search)),
  )
  return withPhones(listPage(rows, q, VEHICLE_SORT, 'addedAt', (v) => v.eventId))
}

/** Uniqueness is by Vehicle ID / User ID — never by DQN (spec §12.2). */
export function vehicleSummary(ds, { from, to }) {
  const adds = ds.vehicleAdditions.filter((v) => inRange(v.addedAt, from, to))
  return {
    additions: adds.length,
    uniqueUsers: new Set(adds.map((v) => v.userId)).size,
    uniqueVehicles: new Set(adds.map((v) => v.vehicleId)).size,
  }
}

// ---- Subscriptions --------------------------------------------------------------------------

const STATUS_SORT = {
  subscriptionId: (s) => s.subscriptionId,
  userId: (s) => s.userId,
  service: (s) => serviceRank(s.service),
  status: (s) => statusRank(s.status),
}

/** Status view: snapshot of the range's LAST day — historical status is never inferred. */
export function listSubscriptionStatuses(ds, q) {
  const { userById, subById } = indexes(ds)
  const { search, phone } = textOf(q)
  const rows = []
  for (const s of ds.snapshotsOn(q.to)) {
    if ((q.service && s.service !== q.service) || (q.status && s.status !== q.status)) continue
    if (!matchesId(s.subscriptionId, q.subscriptionId) || !matchesId(s.userId, q.userId)) continue
    const sub = subById.get(s.subscriptionId)
    if (!sub) continue
    const owner = userById.get(s.userId)
    const maskedPhone = owner ? fullPhoneOf(owner.userId, owner.maskedPhone) : ''
    if (!matchesMaskedPhone(maskedPhone, phone)) continue
    if (
      search &&
      ![s.subscriptionId, s.userId, sub.object.id].some((id) => idContains(id, search)) &&
      !matchesMaskedPhone(maskedPhone, search) &&
      !(sub.object.kind === 'VEHICLE' && matchesPlate(sub.object.display, search))
    ) {
      continue
    }
    rows.push({ ...s, object: sub.object, maskedPhone })
  }
  return listPage(rows, q, STATUS_SORT, 'subscriptionId', (s) => s.subscriptionId)
}

// ---- Subscriptions by user -------------------------------------------------------------------

const SUBSCRIPTION_USER_SORT = {
  userId: (r) => r.userId,
}

const emptyServices = () => ({ VEHICLES: [], PREMIUM: [], EXAM: [], LICENSES: [] })

/**
 * User view: one row per user registered by `to` who has a subscription on `to`.
 * Statuses are the snapshot of `to` in the panels' units (servicesOn) — never inferred.
 */
export function listSubscriptionUsers(ds, q) {
  const { search, phone } = textOf(q)
  // The panels' units (servicesOn): Premium / İmtahan one status per user, no deleted vehicles.
  // `statuses`: keep only these statuses (Abunəliklər lists Aktiv + Balans yoxdur, Gözləmədə too).
  const byUser = new Map()
  for (const [userId, all] of servicesOn(ds, q.to)) {
    const services = emptyServices()
    let any = false
    for (const service of Object.keys(services)) {
      services[service] = all[service].filter((st) => listedStatus(q.statuses, st))
      any ||= services[service].length > 0
    }
    if (any) byUser.set(userId, services)
  }
  const rows = []
  for (const u of ds.users) {
    if (calendarDateOf(u.registeredAt) > q.to) continue
    const services = byUser.get(u.userId)
    if (!services) continue
    if (q.service && !services[q.service].length) continue
    // the phone filter / search match the full number (it is shown unmasked)
    const fullPhone = fullPhoneOf(u.userId, u.maskedPhone)
    if (!matchesId(u.userId, q.userId) || !matchesMaskedPhone(fullPhone, phone)) continue
    if (search && !idContains(u.userId, search) && !matchesMaskedPhone(fullPhone, search)) continue
    rows.push({
      userId: u.userId,
      maskedPhone: u.maskedPhone,
      phone: fullPhone,
      date: q.to,
      services,
    })
  }
  return listPage(rows, q, SUBSCRIPTION_USER_SORT, 'userId', (r) => r.userId)
}

const VEHICLE_SUBSCRIPTION_SORT = {
  userId: (r) => r.userId,
}

const plateIndexCache = new WeakMap()
function plateBySubscription(ds) {
  let ix = plateIndexCache.get(ds)
  if (!ix) {
    ix = new Map(ds.vehicleAdditions.map((a) => [a.subscriptionId, a.plate]))
    plateIndexCache.set(ds, ix)
  }
  return ix
}

/** The Avtomobillər tab (kept name). */
export const listVehicleSubscriptions = (ds, q) => listServiceSubscriptions(ds, { ...q, service: 'VEHICLES' })

/**
 * Avtomobillər / Vəsiqələr tabs: one row per subscription on the `to` snapshot, with the full phone —
 * the unit of their cards (Vəsiqələr per subscription too, user 14.12.2026: list = card). A deleted
 * vehicle is gone from the real DB (never listed); a deleted license is listed (Silinən, in Ümumi).
 */
export function listServiceSubscriptions(ds, q) {
  const service = q.service ?? 'VEHICLES'
  const { search, phone } = textOf(q)
  const plateQuery = q.plate?.trim() ?? ''
  const { userById, subById } = indexes(ds)
  const plates = plateBySubscription(ds)
  const rows = []
  for (const s of ds.snapshotsOn(q.to)) {
    // a deleted vehicle is gone from the real DB — counted nowhere (user, 09.12.2026)
    if (s.service !== service || (service === 'VEHICLES' && isDeletedStatus(s.status)) || !listedStatus(q.statuses, s.status)) continue
    const user = userById.get(s.userId)
    if (!user) continue
    const row = {
      subscriptionId: s.subscriptionId,
      userId: s.userId,
      phone: fullPhoneOf(user.userId, user.maskedPhone),
      plate: service === 'VEHICLES' ? (plates.get(s.subscriptionId) ?? '') : '',
      license: service === 'LICENSES' ? (subById.get(s.subscriptionId)?.object.display ?? '') : '',
      status: s.status,
      date: q.to,
    }
    if (!matchesId(row.userId, q.userId) || !matchesMaskedPhone(row.phone, phone) || !matchesPlate(row.plate, plateQuery)) continue
    if (search && !idContains(row.userId, search) && !matchesMaskedPhone(row.phone, search) && !matchesPlate(row.plate, search)) continue
    rows.push(row)
  }
  return listPage(rows, q, VEHICLE_SUBSCRIPTION_SORT, 'userId', (r) => r.subscriptionId)
}

const EVENT_SORT = {
  occurredAt: (e) => e.occurredAt,
  subscriptionId: (e) => e.subscriptionId,
  userId: (e) => e.userId,
  service: (e) => serviceRank(e.service),
  // as shown (serviceStatusLabel): Deaktiv / Ləğv edilib are one deleted status (Silinən / Deaktiv), one block
  status: (e) => statusRank(isDeletedStatus(e.status) ? 'DELETED' : e.service === 'VEHICLES' ? vehicleStatusOf(e.status) : e.status),
}

export function listSubscriptionEvents(ds, q) {
  const { search, phone } = textOf(q)
  const rows = ds.subscriptionEvents.filter(
    (e) =>
      inRange(e.occurredAt, q.from, q.to) &&
      (!q.service || e.service === q.service) &&
      (!q.status || e.status === q.status) &&
      (!q.initiatedBy || e.initiatedBy === q.initiatedBy) &&
      matchesEventFilters(e, q.eventType, q.eventGroup) &&
      matchesId(e.subscriptionId, q.subscriptionId) &&
      matchesId(e.userId, q.userId) &&
      (!phone || matchesMaskedPhone(phoneOf(e), phone)) &&
      (!search ||
        [e.eventId, e.subscriptionId, e.userId, e.object.id].some((id) => idContains(id, search)) ||
        matchesMaskedPhone(phoneOf(e), search)),
  )
  return withPhones(listPage(rows, q, EVENT_SORT, 'occurredAt', (e) => e.eventId))
}

/**
 * "Silinib": a user-deactivated subscription is deleted automatically ~5 minutes later,
 * so Deaktiv and Ləğv edilib both count as deleted.
 */
const isDeletedStatus = (status) => DELETED_STATUSES.includes(status)

/**
 * Services counted per USER by the last status on every page (user, 09.12.2026): one user = one
 * row; Deaktiv = no open subscription. Avtomobillər / Vəsiqələr count subscriptions.
 */
const USER_UNIT_SERVICES = ['PREMIUM', 'EXAM']
const SNAPSHOT_SERVICES = ['VEHICLES', 'PREMIUM', 'EXAM', 'LICENSES']

/** A move into a deleted status from a non-deleted one (Deaktiv → Ləğv edilib is not a second deletion). */
export function isDeletion(e) {
  return isDeletedStatus(e.status) && !isDeletedStatus(e.previousStatus)
}

/**
 * Subscriptions summary of one service (or all). Snapshot values need the last day;
 * flow values need the whole range (a partial sum is never shown, spec §5).
 * Snapshot (panels' units, see statusesOn): total, active, noBalance (Gözləmədə too),
 * deleted (Deaktiv + Ləğv edilib), inactive. Flow: created, deletions, activated, deactivated.
 * Premium / İmtahan (user, 10.12.2026): created / deletions count USERS (one person once in the
 * range, however many times they subscribed / deleted), like the rest of those tabs.
 */
export function subscriptionSummary(
  ds,
  q,
  coverage,
  snapshotCovered,
) {
  let snapshot = { total: null, active: null, noBalance: null, deleted: null, inactive: null }
  if (snapshotCovered) {
    snapshot = { total: 0, active: 0, noBalance: 0, deleted: 0, inactive: 0 }
    // The panels' units (statusesOn): Premium / İmtahan users by their last status, no deleted
    // vehicles, Vəsiqələr per subscription. Deleted = Deaktiv + Ləğv edilib (same as *_inactive).
    for (const service of q.service ? [q.service] : SNAPSHOT_SERVICES) {
      for (const status of statusesOn(ds, q.to, service)) {
        snapshot.total++
        if (status === 'ACTIVE') snapshot.active++
        else if (NO_BALANCE_STATUSES.includes(status)) snapshot.noBalance++
        else if (isDeletedStatus(status)) {
          snapshot.inactive++
          snapshot.deleted++
        }
      }
    }
    // Avtomobillər "Silinən" (user, 12.12.2026): every vehicle deleted so far — not in the base, so
    // not in statusesOn / Ümumi, but counted here (= vehicles_inactive).
    if (!q.service || q.service === 'VEHICLES') {
      for (const sn of ds.snapshotsOn(q.to)) {
        if (sn.service === 'VEHICLES' && isDeletedStatus(sn.status)) {
          snapshot.inactive++
          snapshot.deleted++
        }
      }
    }
  }
  if (coverage !== 'full') return { ...snapshot, created: null, deletions: null, deletionsFromActive: null, deletionsFromNoBalance: null, activated: null, deactivated: null }
  // One unit once (user, 10.12.2026): Premium / İmtahan a person, Avtomobillər / Vəsiqələr a
  // subscription (all services = the sum of the tabs). Deletions split by the status they left:
  // Aktiv (= the analytics' "Deaktiv olan" by the user / admin) or Balans yoxdur / Gözləmədə.
  const unitOf = (e) => (SINGLE_SUBSCRIPTION_SERVICES.includes(e.service) ? `${e.service}:${e.userId}` : e.subscriptionId)
  const createdBy = new Set()
  const deletedFromActive = new Set()
  const deletedOther = new Set()
  let activated = 0
  let deactivated = 0
  for (const e of ds.subscriptionEvents) {
    if ((q.service && e.service !== q.service) || !inRange(e.occurredAt, q.from, q.to)) continue
    if (e.eventType === 'SUBSCRIPTION_CREATED') createdBy.add(unitOf(e))
    if (isDeletion(e)) (e.previousStatus === 'ACTIVE' ? deletedFromActive : deletedOther).add(unitOf(e))
    if (isActivation(e)) activated++
    if (isDeactivation(e)) deactivated++
  }
  for (const u of deletedFromActive) deletedOther.delete(u)
  return {
    ...snapshot,
    created: createdBy.size,
    deletions: deletedFromActive.size + deletedOther.size,
    deletionsFromActive: deletedFromActive.size,
    deletionsFromNoBalance: deletedOther.size,
    activated,
    deactivated,
  }
}

export function subscriptionInfo(ds, q) {
  const { userById, subById } = indexes(ds)
  const sub = subById.get(q.subscriptionId)
  if (!sub) return null
  return {
    subscription: sub,
    maskedPhone: userById.get(sub.userId)?.maskedPhone ?? null,
    status: statusAt(ds, sub, q.to),
    statusBefore: statusAt(ds, sub, addDays(q.from, -1)),
    events: ds.subscriptionEvents.filter((e) => e.subscriptionId === sub.subscriptionId && inRange(e.occurredAt, q.from, q.to)),
  }
}

// ---- Charges --------------------------------------------------------------------------------

const CHARGE_SORT = {
  chargedAt: (c) => c.chargedAt,
  transactionId: (c) => c.transactionId,
  subscriptionId: (c) => c.subscriptionId,
  userId: (c) => c.userId,
  service: (c) => serviceRank(c.service),
  status: (c) => statusRank(c.status),
}

/** Rows come from `ds.charges` — the raw log deduplicated by transactionId. */
export function listCharges(ds, q) {
  const { search, phone } = textOf(q)
  const rows = ds.charges.filter(
    (c) =>
      inRange(c.chargedAt, q.from, q.to) &&
      (!q.service || c.service === q.service) &&
      (!q.status || c.status === q.status) &&
      (!q.method || c.method === q.method) &&
      matchesId(c.subscriptionId, q.subscriptionId) &&
      matchesId(c.transactionId, q.transactionId) &&
      matchesId(c.userId, q.userId) &&
      (!phone || matchesMaskedPhone(phoneOf(c), phone)) &&
      (!search ||
        [c.transactionId, c.subscriptionId, c.userId].some((id) => idContains(id, search)) ||
        matchesMaskedPhone(phoneOf(c), search)),
  )
  return withPhones(listPage(rows, q, CHARGE_SORT, 'chargedAt', (c) => c.transactionId))
}

export function chargeSummary(ds, { from, to }) {
  const charges = ds.charges.filter((c) => inRange(c.chargedAt, from, to))
  const ok = charges.filter((c) => c.status === 'SUCCESS')
  return {
    attempts: charges.length,
    successful: ok.length,
    failed: charges.filter((c) => c.status === 'FAILED').length,
    uniqueSuccessfulSubscriptions: new Set(ok.map((c) => c.subscriptionId)).size,
  }
}
