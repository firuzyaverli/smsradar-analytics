import { DELETED_STATUSES, fullPhoneOf, isActivation, isDeactivation, isLotteryChance } from '../mock/generator'
import { OPEN_STATUSES, SERVICES } from '../registry/enums'
import { addDays, calendarDateOf, isWithin, maxDate, minDate } from '../utils/dates'
import { idContains, matchesEventFilters, matchesId, matchesMaskedPhone, matchesPlate, sortRows } from './detailQueries'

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

const textOf = (q) => ({ search: q.search?.trim() ?? '', phone: q.phone?.trim() ?? '' })

// ---- Users ----------------------------------------------------------------------------------

const USER_SORT = {
  registeredAt: (u) => u.registeredAt,
  userId: (u) => u.userId,
  lotteryChances: (u) => String(u.lotteryChances), // digit strings compare numerically
}

/** Subscriptions of one service a filter counts: none = all, OPEN = Aktiv + Balans yoxdur, otherwise that status. */
const matching = (list, wanted) =>
  !wanted ? list : list.filter((s) => (wanted === 'OPEN' ? OPEN_STATUSES.includes(s) : s === wanted))

/** Statuses of every user's subscriptions per service on a day (cached per dataset and day). */
const servicesCache = new WeakMap()
function servicesOn(ds, day) {
  let byDay = servicesCache.get(ds)
  if (!byDay) servicesCache.set(ds, (byDay = new Map()))
  let byUser = byDay.get(day)
  if (!byUser) {
    byUser = new Map()
    for (const s of ds.snapshotsOn(day)) {
      let services = byUser.get(s.userId)
      if (!services) byUser.set(s.userId, (services = emptyServices()))
      services[s.service].push(s.status)
    }
    if (byDay.size > 8) byDay.clear()
    byDay.set(day, byUser)
  }
  return byUser
}

/**
 * Loto şansları and Avto hesabat (sold reports per package) are counted up to the list's last
 * day (`to`), like the daily totals.
 */
export function listUsers(ds, q) {
  const { search, phone } = textOf(q)
  const { chanceDays, reportDays } = indexes(ds)
  const services = servicesOn(ds, q.to)
  const rows = ds.users
    .filter(
      (u) =>
        inRange(u.registeredAt, q.from, q.to) &&
        (!q.platform || u.platform === q.platform) &&
        (!q.accountStatus || u.accountStatus === q.accountStatus) &&
        matchesId(u.userId, q.userId) &&
        matchesMaskedPhone(u.maskedPhone, phone) &&
        (!search || idContains(u.userId, search) || matchesMaskedPhone(u.maskedPhone, search)),
    )
    .map(({ cardFrom: _cf, cardUntil: _cu, cardFirstAt, ...account }) => ({
      ...account,
      lotteryChances: countUpTo(chanceDays.get(account.userId), q.to),
      autoReports: {
        AZN_3: countUpTo(reportDays.get(account.userId)?.AZN_3, q.to),
        AZN_6: countUpTo(reportDays.get(account.userId)?.AZN_6, q.to),
      },
      // Up to the list's last day: added a card at any time until then (even if removed later).
      hasCard: !!cardFirstAt && cardFirstAt <= q.to,
      services: services.get(account.userId) ?? emptyServices(),
    }))
    // A service filter keeps users with at least one subscription it counts (ANY: any status).
    .filter((u) => SERVICES.every((s) => !q.services?.[s] || matching(u.services[s], q.services[s]).length > 0))
    .filter((u) => (!q.lottery || u.lotteryChances > 0) && (!q.card || u.hasCard))
    // Avto hesabat package: bought at least one report of it by the day.
    .filter((u) => !q.autoReport || u.autoReports[q.autoReport] > 0)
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
  status: (v) => v.status,
  platform: (v) => v.platform,
}

export function listVehicles(ds, q) {
  const { search, phone } = textOf(q)
  const plate = q.plate?.trim() ?? ''
  const rows = ds.vehicleAdditions.filter(
    (v) =>
      inRange(v.addedAt, q.from, q.to) &&
      (!q.platform || v.platform === q.platform) &&
      (!q.status || v.status === q.status) &&
      matchesId(v.vehicleId, q.vehicleId) &&
      matchesId(v.userId, q.userId) &&
      matchesMaskedPhone(v.maskedPhone, phone) &&
      matchesPlate(v.plate, plate) &&
      (!search ||
        [v.vehicleId, v.userId, v.subscriptionId, v.eventId].some((id) => idContains(id, search)) ||
        matchesMaskedPhone(v.maskedPhone, search) ||
        matchesPlate(v.plate, search)),
  )
  return listPage(rows, q, VEHICLE_SORT, 'addedAt', (v) => v.eventId)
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
  service: (s) => s.service,
  status: (s) => s.status,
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
    const maskedPhone = userById.get(s.userId)?.maskedPhone ?? ''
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
 * Statuses are the snapshot of `to` — never inferred.
 */
export function listSubscriptionUsers(ds, q) {
  const { search, phone } = textOf(q)
  const byUser = new Map()
  for (const s of ds.snapshotsOn(q.to)) {
    // `statuses`: keep only these statuses (Abunəliklər lists Aktiv + Balans yoxdur)
    if (q.statuses && !q.statuses.includes(s.status)) continue
    let services = byUser.get(s.userId)
    if (!services) byUser.set(s.userId, (services = emptyServices()))
    services[s.service].push(s.status)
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

/** Avtomobillər tab: one row per vehicle subscription on the `to` snapshot, with the full phone. */
export function listVehicleSubscriptions(ds, q) {
  const { search, phone } = textOf(q)
  const plateQuery = q.plate?.trim() ?? ''
  const { userById } = indexes(ds)
  const plates = plateBySubscription(ds)
  const rows = []
  for (const s of ds.snapshotsOn(q.to)) {
    if (s.service !== 'VEHICLES' || (q.statuses && !q.statuses.includes(s.status))) continue
    const user = userById.get(s.userId)
    if (!user) continue
    const row = {
      subscriptionId: s.subscriptionId,
      userId: s.userId,
      phone: fullPhoneOf(user.userId, user.maskedPhone),
      plate: plates.get(s.subscriptionId) ?? '',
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
  service: (e) => e.service,
  status: (e) => e.status,
}

export function listSubscriptionEvents(ds, q) {
  const { search, phone } = textOf(q)
  const rows = ds.subscriptionEvents.filter(
    (e) =>
      inRange(e.occurredAt, q.from, q.to) &&
      (!q.service || e.service === q.service) &&
      (!q.status || e.status === q.status) &&
      matchesEventFilters(e, q.eventType, q.eventGroup) &&
      matchesId(e.subscriptionId, q.subscriptionId) &&
      matchesId(e.userId, q.userId) &&
      matchesMaskedPhone(e.maskedPhone, phone) &&
      (!search ||
        [e.eventId, e.subscriptionId, e.userId, e.object.id].some((id) => idContains(id, search)) ||
        matchesMaskedPhone(e.maskedPhone, search)),
  )
  return listPage(rows, q, EVENT_SORT, 'occurredAt', (e) => e.eventId)
}

/**
 * "Silinib": a user-deactivated subscription is deleted automatically ~5 minutes later,
 * so Deaktiv and Ləğv edilib both count as deleted.
 */
const isDeletedStatus = (status) => DELETED_STATUSES.includes(status)

/** A move into a deleted status from a non-deleted one (Deaktiv → Ləğv edilib is not a second deletion). */
export function isDeletion(e) {
  return isDeletedStatus(e.status) && !isDeletedStatus(e.previousStatus)
}

/**
 * Subscriptions summary of one service (or all). Snapshot values need the last day;
 * flow values need the whole range (a partial sum is never shown, spec §5).
 * Snapshot: total (every subscription ever created, deleted included), active, noBalance,
 * deleted (Deaktiv + Ləğv edilib), inactive. Flow: created, deletions, activated, deactivated.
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
    for (const s of ds.snapshotsOn(q.to)) {
      if (q.service && s.service !== q.service) continue
      snapshot.total++
      if (s.status === 'ACTIVE') snapshot.active++
      else if (s.status === 'NO_BALANCE') snapshot.noBalance++
      if (isDeletedStatus(s.status)) snapshot.inactive++ // Deaktiv = Deaktiv + Ləğv edilib (same as *_inactive)
      if (isDeletedStatus(s.status)) snapshot.deleted++
    }
  }
  if (coverage !== 'full') return { ...snapshot, created: null, deletions: null, activated: null, deactivated: null }
  let created = 0
  let deletions = 0
  let activated = 0
  let deactivated = 0
  for (const e of ds.subscriptionEvents) {
    if ((q.service && e.service !== q.service) || !inRange(e.occurredAt, q.from, q.to)) continue
    if (e.eventType === 'SUBSCRIPTION_CREATED') created++
    if (isDeletion(e)) deletions++
    if (isActivation(e)) activated++
    if (isDeactivation(e)) deactivated++
  }
  return { ...snapshot, created, deletions, activated, deactivated }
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
  service: (c) => c.service,
  status: (c) => c.status,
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
      matchesMaskedPhone(c.maskedPhone, phone) &&
      (!search ||
        [c.transactionId, c.subscriptionId, c.userId].some((id) => idContains(id, search)) ||
        matchesMaskedPhone(c.maskedPhone, search)),
  )
  return listPage(rows, q, CHARGE_SORT, 'chargedAt', (c) => c.transactionId)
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
