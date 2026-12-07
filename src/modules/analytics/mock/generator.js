import { ERROR_CODE_LABELS } from '../registry/labels'
import { METRICS } from '../registry/metrics'
import { addDays, calendarDateOf, eachDay, zonedTimeToUtc } from '../utils/dates'
import { createRng } from './prng'

/**
 * Deterministic, linked mock dataset (spec §7).
 * Entities are generated once; every daily aggregate is computed FROM these entities,
 * so aggregates and detail rows always reconcile. No synthetic personal data:
 * phones are masked at generation time, plates/IDs are synthetic.
 */

const PLATFORM_WEIGHTS = [
  ['ANDROID', 58],
  ['IOS', 30],
  ['WEB', 6],
  ['SMS', 3],
  ['OTHER', 2],
  ['UNKNOWN', 1],
]
const PHONE_PREFIXES = ['10', '50', '51', '55', '60', '70', '77', '99']
const PLATE_REGIONS = ['10', '77', '90', '99', '01', '20', '50', '85']
const PLATE_LETTERS = 'ABCDEFGHJKLMNPRSTUVXYZ'

/** Services where a user can have only one open (non-deleted) subscription at a time. */
export const SINGLE_SUBSCRIPTION_SERVICES = ['PREMIUM', 'EXAM']
/** Deaktiv / Ləğv edilib = deleted (a deactivated subscription is removed automatically). */
export const DELETED_STATUSES = ['INACTIVE', 'CANCELLED']

/** Users of the base registered up to this many days before the daily interval (`from`). */
const BASELINE_REGISTRATION_DAYS = 700

/**
 * First day of the base's history: the earliest possible registration. Before `from` only the
 * subscription history exists (mock/history.js, read by the lifecycle analytics); the daily
 * panels start at `from`.
 */
export const demoHistoryFrom = (config) => addDays(config.from, -(BASELINE_REGISTRATION_DAYS + 1))

/** New subscriptions per day in the interval, all services together (inclusive range). */
const DAILY_NEW_SUBSCRIPTIONS = [100, 200]
/** How a day's new subscriptions split across the services (the former per-service ranges' ratio). */
const DAILY_SERVICE_SHARE = { PREMIUM: 0.1, EXAM: 0.07, LICENSES: 0.09 }

/** A day's total → per-service counts; Avtomobillər takes the rest (≈ 74%). */
function dailyQuota(total) {
  const out = {}
  let rest = total
  for (const [service, share] of Object.entries(DAILY_SERVICE_SHARE)) {
    out[service] = Math.round(total * share)
    rest -= out[service]
  }
  out.VEHICLES = rest
  return out
}

const BASELINE_STATUS = [
  ['ACTIVE', 70],
  ['INACTIVE', 15],
  ['NO_BALANCE', 7],
  ['CANCELLED', 5],
  ['PENDING', 3],
]

const CHARGE_STATUS_WEIGHTS = [
  ['SUCCESS', 86],
  ['FAILED', 11],
  ['PENDING', 2],
  ['UNKNOWN', 1],
]

function maskedPhone(rng) {
  return `+994 ${rng.pick(PHONE_PREFIXES)} *** ** ${String(rng.int(0, 99)).padStart(2, '0')}`
}

/**
 * DEMO full phone: the masked phone with its hidden digits filled from the user ID, so the
 * main PRNG sequence (and every aggregate) is unchanged. Synthetic, not a real number.
 */
export function fullPhoneOf(userId, masked) {
  let h = Math.imul(Number(userId) ^ 0x5bd1e995, 0x9e3779b1) >>> 0
  const digit = () => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0
    return String(h % 10)
  }
  return masked.replace(/\*/g, digit)
}

/** A stable number in [0, 1) from a string (FNV-1a) — values drawn without the main PRNG. */
export function hash01(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0) / 2 ** 32
}

/**
 * Who made a subscription status change: USER, ADMIN (admin panel / call center) or SYSTEM
 * (billing: Balans yoxdur, an ended period). From a hash of the event, not from the main PRNG,
 * so every other value of the dataset stays the same.
 */
export function initiatorOf({ subscriptionId, eventType, status, occurredAt }) {
  if (status === 'NO_BALANCE' || eventType === 'SUBSCRIPTION_EXPIRED') return 'SYSTEM'
  const u = hash01(`${subscriptionId}|${occurredAt}`)
  if (status === 'INACTIVE' || status === 'CANCELLED') return u < 0.08 ? 'ADMIN' : 'USER'
  if (eventType === 'SUBSCRIPTION_REACTIVATED') return u < 0.3 ? 'ADMIN' : 'USER'
  return 'USER'
}

function plate(rng) {
  const letters = `${rng.pick([...PLATE_LETTERS])}${rng.pick([...PLATE_LETTERS])}`
  return `${rng.pick(PLATE_REGIONS)}-${letters}-${String(rng.int(1, 999)).padStart(3, '0')}`
}

function instantOn(date, rng, minSecond = 0, maxSecond = 86_399) {
  return zonedTimeToUtc(date, rng.int(minSecond, maxSecond)).toISOString()
}

function secondsOfDay(iso) {
  const d = new Date(iso)
  // Seconds since Baku midnight of that instant's Baku date.
  const day = calendarDateOf(d)
  return Math.round((d.getTime() - zonedTimeToUtc(day).getTime()) / 1000)
}

const datePart = (date) => date.replaceAll('-', '')

const OPERATOR_BY_PREFIX = {
  '10': 'AZERCELL',
  '50': 'AZERCELL',
  '51': 'AZERCELL',
  '55': 'BAKCELL',
  '99': 'BAKCELL',
  '70': 'NAR',
  '77': 'NAR',
  '60': 'NAXTEL',
}

/** Most users never bought a Qəza tarixçəsi report; 3 AZN is the more common package. */
const ACCIDENT_HISTORY_WEIGHTS = [
  [null, 82],
  ['AZN_3', 12],
  ['AZN_6', 6],
]

const PRODUCT_STATUS_WEIGHTS = [
  ['INACTIVE', 68],
  ['ACTIVE', 16],
  ['NO_BALANCE', 9],
  ['BALANCE_CHECKING', 4],
  ['ACTIVE_PENDING', 3],
]

/** Operator from the visible prefix of a masked phone (`+994 55 *** ** 12` → Bakcell). */
export function operatorOf(masked) {
  return OPERATOR_BY_PREFIX[masked.split(' ')[1] ?? ''] ?? 'UNKNOWN'
}

/**
 * General-admin account fields of a user (İstifadəçilər list). They come from a separate
 * per-user PRNG so adding them never shifts the main sequence (aggregates stay identical).
 * Not linked to the EXAM/PREMIUM subscriptions: the admin's per-user statuses
 * (e.g. "Balans yoxlanılır") have no subscription equivalent yet — the backend maps them later.
 */
function accountFields(
  config,
  userId,
  phone,
) {
  const rng = createRng((config.seed ^ Math.imul(Number(userId), 0x9e3779b1)) >>> 0)
  // Two former per-user product statuses (now taken from the subscriptions): still drawn, so
  // the fields below keep their values.
  rng.weighted(PRODUCT_STATUS_WEIGHTS)
  rng.weighted(PRODUCT_STATUS_WEIGHTS)
  return {
    operator: operatorOf(phone),
    accountStatus: rng.chance(0.04) ? 'DELETED' : 'ACTIVE',
    // Drawn last, so the fields above keep their values.
    accidentHistory: rng.weighted(ACCIDENT_HISTORY_WEIGHTS),
  }
}

export function generateDemoDataset(config) {
  const rng = createRng(config.seed)
  const days = eachDay(config.from, config.to)
  const baselineDay = addDays(config.from, -1)

  let nextUserId = 100001
  let nextVehicleId = 180001
  let nextSubscriptionId = 40001
  let nextLicenseId = 70001

  const users = []
  const usersByDay = days.map(() => [])
  const userById = new Map()
  const vehicleAdditions = []
  const knownVehicles = []
  const subStates = []
  const singleSubs = new Map()
  const subscriptionEvents = []
  const chargeLog = []

  const newUser = (registeredAt) => {
    const userId = String(nextUserId++)
    const phone = maskedPhone(rng)
    const user = {
      userId,
      maskedPhone: phone,
      platform: rng.weighted(PLATFORM_WEIGHTS),
      registeredAt,
      ...accountFields(config, userId, phone),
      cardFrom: null,
      cardUntil: null,
      cardFirstAt: null,
    }
    users.push(user)
    userById.set(user.userId, user)
    return user
  }

  const newSubscription = (
    user,
    service,
    object,
    createdAt,
    createdDayIndex,
    initialStatus,
    everActive,
  ) => {
    const sub = {
      subscriptionId: String(nextSubscriptionId++),
      userId: user.userId,
      service,
      object,
      createdAt,
    }
    const state = {
      sub,
      maskedPhone: user.maskedPhone,
      status: initialStatus,
      everActive,
      billingDay: rng.int(1, 31), // 1–31; billingDayIn() moves 29–31 to the last day of shorter months, so every day bills
      createdDayIndex,
      statusByDay: days.map(() => null),
    }
    subStates.push(state)
    if (SINGLE_SUBSCRIPTION_SERVICES.includes(service)) {
      const key = `${user.userId}:${service}`
      const list = singleSubs.get(key)
      if (list) list.push(state)
      else singleSubs.set(key, [state])
    }
    return state
  }

  /**
   * Premium / İmtahan: a user has at most one non-deleted subscription at a time, so no new one
   * is created and no deleted one comes back while another is open (Aktiv, Balans yoxdur, Gözləmədə).
   */
  const hasOpenSingle = (userId, service, except) =>
    (singleSubs.get(`${userId}:${service}`) ?? []).some((s) => s !== except && !DELETED_STATUSES.includes(s.status))

  const transition = (s, eventType, status, at) => {
    subscriptionEvents.push({
      subscriptionId: s.sub.subscriptionId,
      userId: s.sub.userId,
      maskedPhone: s.maskedPhone,
      service: s.sub.service,
      object: s.sub.object,
      eventType,
      previousStatus: s.status,
      status,
      occurredAt: at,
      initiatedBy: initiatorOf({ subscriptionId: s.sub.subscriptionId, eventType, status, occurredAt: at }),
    })
    if (status === 'ACTIVE') s.everActive = true
    s.status = status
  }

  const serviceObject = (service, user) => {
    switch (service) {
      case 'LICENSES': {
        const id = String(nextLicenseId++)
        return { kind: 'LICENSE', id, display: `AZE ****${String(rng.int(0, 9999)).padStart(4, '0')}` }
      }
      case 'PREMIUM':
        return { kind: 'PREMIUM', id: user.userId, display: `Premium · User ${user.userId}` }
      case 'EXAM':
        return { kind: 'EXAM', id: user.userId, display: `İmtahan · User ${user.userId}` }
      case 'VEHICLES':
        throw new Error('Vehicle subscriptions are created through vehicle additions')
    }
  }

  const addVehicle = (user, addedAt, dayIndex, additionType) => {
    let vehicle
    let type
    if (dayIndex >= 0 && knownVehicles.length > 50 && rng.chance(0.08)) {
      vehicle = rng.pick(knownVehicles)
      type = 'RE_ADDITION'
    } else {
      vehicle = { vehicleId: String(nextVehicleId++), plate: plate(rng) }
      knownVehicles.push(vehicle)
      type = additionType ?? 'FIRST_ADDITION'
    }
    const object = {
      kind: 'VEHICLE',
      id: vehicle.vehicleId,
      display: `NV ${vehicle.vehicleId} · ${vehicle.plate}`,
    }
    const baseline = dayIndex < 0
    const initial = baseline ? rng.weighted(BASELINE_STATUS) : 'PENDING'
    const s = newSubscription(user, 'VEHICLES', object, addedAt, dayIndex, initial, baseline && initial !== 'PENDING' && (initial === 'ACTIVE' || rng.chance(0.8)))
    vehicleAdditions.push({
      eventId: '',
      vehicleId: vehicle.vehicleId,
      userId: user.userId,
      maskedPhone: user.maskedPhone,
      plate: vehicle.plate,
      subscriptionId: s.sub.subscriptionId,
      platform: user.platform,
      status: initial,
      addedAt,
      additionType: type,
    })
    return s
  }

  // ---- Baseline (before the interval) -------------------------------------------------------
  /** A date `offset` days after `day`, never later than the baseline day. */
  const beforeInterval = (day, offset) => {
    const d = addDays(day, offset)
    return d > baselineDay ? baselineDay : d
  }
  for (let i = 0; i < config.baseUsers; i++) {
    const regDay = addDays(baselineDay, -rng.int(0, BASELINE_REGISTRATION_DAYS))
    const user = newUser(instantOn(regDay, rng))
    if (rng.chance(0.35)) user.cardFrom = user.cardFirstAt = beforeInterval(regDay, rng.int(0, 30))
    const vehicleCount = rng.weighted([
      [0, 35],
      [1, 45],
      [2, 15],
      [3, 5],
    ])
    for (let v = 0; v < vehicleCount; v++) {
      addVehicle(user, instantOn(beforeInterval(regDay, rng.int(0, 60)), rng), -1, rng.chance(0.05) ? 'UNKNOWN' : undefined)
    }
    for (const [service, p] of [
      ['PREMIUM', 0.25],
      ['EXAM', 0.2],
      ['LICENSES', 0.3],
    ]) {
      if (rng.chance(p)) {
        const status = rng.weighted(BASELINE_STATUS)
        newSubscription(
          user,
          service,
          serviceObject(service, user),
          instantOn(beforeInterval(regDay, rng.int(0, 90)), rng),
          -1,
          status,
          status === 'ACTIVE' || (status !== 'PENDING' && rng.chance(0.8)),
        )
      }
    }
  }

  // ---- Interval, day by day -----------------------------------------------------------------
  const activeUsersPool = [...users]

  days.forEach((day, dayIndex) => {
    const dayOfMonth = Number(day.slice(8, 10))
    const monthLength = billingDayIn(day, 31)
    // New registrations
    const newCount = rng.int(25, 60)
    for (let i = 0; i < newCount; i++) {
      // Registrations end by 23:00 so same-day activity can always follow the registration.
      const u = newUser(instantOn(day, rng, 0, 82_800))
      usersByDay[dayIndex]?.push(u)
      activeUsersPool.push(u)
    }
    /** Earliest second of `day` at which the user exists (registration time for today's users). */
    const after = (u) =>
      calendarDateOf(u.registeredAt) === day ? Math.min(secondsOfDay(u.registeredAt) + 60, 86_000) : 0
    const pickUser = () => {
      const todays = usersByDay[dayIndex] ?? []
      return todays.length > 0 && rng.chance(0.35) ? rng.pick(todays) : rng.pick(activeUsersPool)
    }

    // Card changes
    for (let i = rng.int(5, 20); i > 0; i--) {
      const u = pickUser()
      if (!u.cardFrom || (u.cardUntil && u.cardUntil <= day)) {
        u.cardFrom = day
        u.cardUntil = null
        u.cardFirstAt ??= day
      }
    }
    for (let i = rng.int(0, 4); i > 0; i--) {
      const u = rng.pick(activeUsersPool)
      if (u.cardFrom && u.cardFrom < day && !u.cardUntil) u.cardUntil = day
    }

    // Created subscriptions: CREATED (null → PENDING) is a creation, not a status transition.
    const created = []
    const quota = dailyQuota(rng.int(DAILY_NEW_SUBSCRIPTIONS[0], DAILY_NEW_SUBSCRIPTIONS[1]))
    for (let i = quota.VEHICLES; i > 0; i--) {
      const u = pickUser()
      created.push(addVehicle(u, instantOn(day, rng, after(u), 86_000), dayIndex))
    }
    for (const service of ['PREMIUM', 'EXAM', 'LICENSES']) {
      // A user with an open Premium/İmtahan is skipped; a few extra picks keep the day's total.
      let left = quota[service]
      for (let tries = left * 3; left > 0 && tries > 0; tries--) {
        const u = pickUser()
        if (hasOpenSingle(u.userId, service)) continue
        created.push(newSubscription(u, service, serviceObject(service, u), instantOn(day, rng, after(u), 86_000), dayIndex, 'PENDING', false))
        left--
      }
    }
    for (const s of created) {
      subscriptionEvents.push({
        subscriptionId: s.sub.subscriptionId,
        userId: s.sub.userId,
        maskedPhone: s.maskedPhone,
        service: s.sub.service,
        object: s.sub.object,
        eventType: 'SUBSCRIPTION_CREATED',
        previousStatus: null,
        status: 'PENDING',
        occurredAt: s.sub.createdAt,
        initiatedBy: 'USER',
      })
    }

    // Daily lifecycle of every existing subscription: at most one transition per day.
    for (const s of subStates) {
      if (s.createdDayIndex > dayIndex) continue
      const createdToday = s.createdDayIndex === dayIndex
      const notBefore = createdToday ? Math.min(secondsOfDay(s.sub.createdAt) + 60, 86_399) : 0
      const at = () => instantOn(day, rng, notBefore, 86_399)

      if (createdToday) {
        if (rng.chance(0.85)) transition(s, 'SUBSCRIPTION_ACTIVATED', 'ACTIVE', at())
      } else if (s.status === 'ACTIVE') {
        // Charge on the billing day.
        let deactivatedByCharge = false
        if (dayOfMonth === Math.min(s.billingDay, monthLength)) {
          const user = userById.get(s.sub.userId)
          const hasCard = !!user?.cardFrom && user.cardFrom <= day && (!user.cardUntil || user.cardUntil > day)
          const method = hasCard
            ? rng.weighted([
                ['BANK_CARD', 92],
                ['MOBILE_BALANCE', 7],
                ['OTHER', 1],
              ])
            : rng.weighted([
                ['MOBILE_BALANCE', 95],
                ['OTHER', 3],
                ['UNKNOWN', 2],
              ])
          const status = rng.weighted(CHARGE_STATUS_WEIGHTS)
          let errorCode
          if (status === 'FAILED') {
            errorCode =
              method === 'BANK_CARD'
                ? rng.pick(['CARD_EXPIRED', 'PAYMENT_DECLINED', 'NETWORK_ERROR', 'TIMEOUT'])
                : rng.weighted([
                    ['INSUFFICIENT_BALANCE', 80],
                    ['OPERATOR_ERROR', 10],
                    ['TIMEOUT', 5],
                    ['UNKNOWN_ERROR', 5],
                  ])
          }
          const chargedAt = instantOn(day, rng, 0, 40_000)
          const attempt = {
            subscriptionId: s.sub.subscriptionId,
            userId: s.sub.userId,
            maskedPhone: s.maskedPhone,
            service: s.sub.service,
            status,
            method,
            chargedAt,
            ...(errorCode ? { errorCode, errorMessage: ERROR_CODE_LABELS[errorCode] } : {}),
            dup: rng.chance(0.004),
          }
          chargeLog.push(attempt)
          if (errorCode === 'INSUFFICIENT_BALANCE' && rng.chance(0.5)) {
            transition(s, 'SUBSCRIPTION_DEACTIVATED', 'NO_BALANCE', instantOn(day, rng, 40_001, 86_399))
            deactivatedByCharge = true
          }
        }
        if (!deactivatedByCharge) {
          const r = rng.next()
          if (r < 0.006) transition(s, 'SUBSCRIPTION_DEACTIVATED', 'INACTIVE', at())
          else if (r < 0.008) transition(s, 'SUBSCRIPTION_EXPIRED', 'NO_BALANCE', at()) // an ended period = Balans yoxdur (real system)
          else if (r < 0.009) transition(s, 'SUBSCRIPTION_CANCELLED', 'CANCELLED', at())
        }
      } else if (s.status === 'INACTIVE' || s.status === 'NO_BALANCE') {
        const r = rng.next()
        if (r < 0.02) {
          // A restored Premium/İmtahan subscription must not become a second open one.
          if (!hasOpenSingle(s.sub.userId, s.sub.service, s)) {
            transition(s, s.everActive ? 'SUBSCRIPTION_REACTIVATED' : 'SUBSCRIPTION_ACTIVATED', 'ACTIVE', at())
          }
        } else if (r < 0.022) {
          // Cancellation of an already inactive subscription: not a deactivation (previousStatus ≠ ACTIVE).
          transition(s, 'SUBSCRIPTION_CANCELLED', 'CANCELLED', at())
        }
      } else if (s.status === 'PENDING') {
        if (rng.chance(0.1)) transition(s, 'SUBSCRIPTION_ACTIVATED', 'ACTIVE', at())
      }
      s.statusByDay[dayIndex] = s.status
    }
  })

  // ---- IDs, ordered chronologically within each day ----------------------------------------
  const byInstant = (get) => (a, b) => get(a).localeCompare(get(b))

  const eventCounters = new Map()
  const nextEventId = (iso) => {
    const d = datePart(calendarDateOf(iso))
    const n = (eventCounters.get(d) ?? 0) + 1
    eventCounters.set(d, n)
    return `EVT-${d}-${String(n).padStart(6, '0')}`
  }

  ;
  const pendingIds = []
  const finalEvents = subscriptionEvents.map((e) => {
    const ev = { eventId: '', ...e }
    pendingIds.push({ at: e.occurredAt, assign: (id) => (ev.eventId = id) })
    return ev
  })
  for (const v of vehicleAdditions) pendingIds.push({ at: v.addedAt, assign: (id) => (v.eventId = id) })
  pendingIds.sort(byInstant((p) => p.at))
  for (const p of pendingIds) p.assign(nextEventId(p.at))
  finalEvents.sort(byInstant((e) => e.occurredAt))
  vehicleAdditions.sort(byInstant((v) => v.addedAt))

  const txCounters = new Map()
  chargeLog.sort(byInstant((c) => c.chargedAt))
  const finalChargeLog = []
  for (const { dup, ...c } of chargeLog) {
    const d = datePart(calendarDateOf(c.chargedAt))
    const n = (txCounters.get(d) ?? 0) + 1
    txCounters.set(d, n)
    const attempt = { transactionId: `CHG-${d}-${String(n).padStart(6, '0')}`, ...c }
    finalChargeLog.push(attempt)
    if (dup) finalChargeLog.push({ ...attempt })
  }
  const charges = dedupeCharges(finalChargeLog)

  // ---- Daily aggregates computed from the entities ------------------------------------------
  const subById = new Map(subStates.map((s) => [s.sub.subscriptionId, s]))
  const dayIndexOf = new Map(days.map((d, i) => [d, i]))
  const dailyMetrics = computeDailyMetrics({
    config,
    days,
    users,
    subStates,
    vehicleAdditions,
    events: finalEvents,
    charges,
  })

  return {
    config,
    generatedAt: zonedTimeToUtc(config.referenceDate, 18 * 3600).toISOString(),
    users,
    vehicleAdditions,
    subscriptions: subStates.map((s) => s.sub),
    subscriptionEvents: finalEvents,
    chargeLog: finalChargeLog,
    charges,
    dailyMetrics,
    statusOn(subscriptionId, date) {
      const i = dayIndexOf.get(date)
      if (i === undefined) return null
      return subById.get(subscriptionId)?.statusByDay[i] ?? null
    },
    snapshotsOn(date) {
      const i = dayIndexOf.get(date)
      if (i === undefined) return []
      const out = []
      for (const s of subStates) {
        const status = s.statusByDay[i]
        if (status) out.push({ date, subscriptionId: s.sub.subscriptionId, userId: s.sub.userId, service: s.sub.service, status })
      }
      return out
    },
  }
}

/** Keeps the first attempt per transactionId (spec §5/§12.4). */
/** Billing day 29–31 falls on the month's last day in shorter months (no month is skipped). */
export function billingDayIn(day, billingDay) {
  const [y, m] = day.split('-').map(Number)
  return Math.min(billingDay, new Date(Date.UTC(y, m, 0)).getUTCDate())
}

export function dedupeCharges(log) {
  const seen = new Set()
  const out = []
  for (const c of log) {
    if (seen.has(c.transactionId)) continue
    seen.add(c.transactionId)
    out.push(c)
  }
  return out
}

/** Activation = non-ACTIVE → ACTIVE; deactivation = ACTIVE → non-ACTIVE (spec §6). */
/** Loto şansı: SMSRadar gives the user one chance for every successful Premium payment. */
export function isLotteryChance(c) {
  return c.service === 'PREMIUM' && c.status === 'SUCCESS'
}

export function isActivation(e) {
  return (
    (e.eventType === 'SUBSCRIPTION_ACTIVATED' || e.eventType === 'SUBSCRIPTION_REACTIVATED') &&
    e.previousStatus !== 'ACTIVE' &&
    e.status === 'ACTIVE'
  )
}

export function isDeactivation(e) {
  return (
    (e.eventType === 'SUBSCRIPTION_DEACTIVATED' ||
      e.eventType === 'SUBSCRIPTION_EXPIRED' ||
      e.eventType === 'SUBSCRIPTION_CANCELLED') &&
    e.previousStatus === 'ACTIVE' &&
    e.status !== 'ACTIVE'
  )
}

/** Snapshot services in metric order; their indexes drive the per-day counters. */
const SNAPSHOT_SERVICES = ['VEHICLES', 'PREMIUM', 'EXAM', 'LICENSES']
const PREMIUM_INDEX = SNAPSHOT_SERVICES.indexOf('PREMIUM')
const EXAM_INDEX = SNAPSHOT_SERVICES.indexOf('EXAM')

function computeDailyMetrics({ config, days, users, subStates, vehicleAdditions, events, charges }) {
  const out = []
  const serviceOf = new Map(METRICS.map((m) => [m.key, m.service ?? '']))
  const push = (date, metricKey, value) => {
    // Snapshots are computed the next day at 00:05 Baku; the reference day is provisional.
    const updatedAt =
      date === config.referenceDate
        ? zonedTimeToUtc(date, 18 * 3600).toISOString()
        : zonedTimeToUtc(addDays(date, 1), 300).toISOString()
    out.push({ datasetId: 'demo', date, metricKey, service: serviceOf.get(metricKey) ?? '', value, source: 'MOCK', updatedAt })
  }

  const prefix = { VEHICLES: 'vehicles', PREMIUM: 'premium', EXAM: 'exam', LICENSES: 'licenses' }
  const byDay = (items, at) => {
    const m = new Map()
    for (const x of items) {
      const d = calendarDateOf(at(x))
      let list = m.get(d)
      if (!list) m.set(d, (list = []))
      list.push(x)
    }
    return m
  }
  const usersByDay = byDay(users, (u) => u.registeredAt)
  const additionsByDay = byDay(vehicleAdditions, (v) => v.addedAt)
  const eventsByDay = byDay(events, (e) => e.occurredAt)
  const chargesByDay = byDay(charges, (c) => c.chargedAt)

  // Resolved once and aligned by index (Intl calls and per-row lookups dominate generation time).
  const registrationDate = users.map((u) => calendarDateOf(u.registeredAt))
  const serviceIndex = subStates.map((s) => SNAPSHOT_SERVICES.indexOf(s.sub.service))

  // Loto şansları: running total of successful Premium payments (one chance each).
  let lottery = 0

  days.forEach((day, i) => {
    // Subscription snapshots — numeric counters: this loop runs days × subscriptions times.
    const active = new Array(SNAPSHOT_SERVICES.length).fill(0)
    const inactive = new Array(SNAPSHOT_SERVICES.length).fill(0)
    const total = new Array(SNAPSHOT_SERVICES.length).fill(0)
    const activePremium = new Set()
    const activeExam = new Set()
    subStates.forEach((s, k) => {
      const status = s.statusByDay[i]
      if (!status) return
      const x = serviceIndex[k] ?? 0
      total[x] = (total[x] ?? 0) + 1
      if (status === 'ACTIVE') {
        active[x] = (active[x] ?? 0) + 1
        if (x === PREMIUM_INDEX) activePremium.add(s.sub.userId)
        else if (x === EXAM_INDEX) activeExam.add(s.sub.userId)
      } else if (DELETED_STATUSES.includes(status)) inactive[x] = (inactive[x] ?? 0) + 1 // Deaktiv = Deaktiv + Ləğv edilib
    })
    SNAPSHOT_SERVICES.forEach((service, x) => {
      const p = prefix[service]
      push(day, `${p}_active`, active[x] ?? 0)
      push(day, `${p}_inactive`, inactive[x] ?? 0)
      push(day, `${p}_total`, total[x] ?? 0)
    })

    // Customer snapshots
    let usersTotal = 0
    let cardCustomers = 0
    let accidentAzn3 = 0
    let accidentAzn6 = 0
    users.forEach((u, k) => {
      if ((registrationDate[k] ?? '') > day) return
      usersTotal++
      // Kart müştəriləri: added a card by the end of the day (cumulative, as on Ümumi statistika).
      if (u.cardFirstAt && u.cardFirstAt <= day) cardCustomers++
      // Qəza tarixçəsi: users registered by the end of the day with that package (= İstifadəçilər list).
      if (u.accidentHistory === 'AZN_3') accidentAzn3++
      else if (u.accidentHistory === 'AZN_6') accidentAzn6++
    })
    push(day, 'users_total', usersTotal)
    push(day, 'card_customers_total', cardCustomers)
    push(day, 'accident_history_azn3', accidentAzn3)
    push(day, 'accident_history_azn6', accidentAzn6)
    push(day, 'accident_history_total', accidentAzn3 + accidentAzn6)
    lottery += (chargesByDay.get(day) ?? []).filter(isLotteryChance).length
    push(day, 'lottery_chances_total', lottery)
    let both = 0
    for (const u of activePremium) if (activeExam.has(u)) both++
    push(day, 'premium_exam_active_users', both)

    // Flows (daily)
    push(day, 'new_users', usersByDay.get(day)?.length ?? 0)
    const adds = additionsByDay.get(day) ?? []
    push(day, 'vehicle_additions', adds.length)
    push(day, 'unique_vehicle_users', new Set(adds.map((a) => a.userId)).size)
    push(day, 'unique_vehicles_added', new Set(adds.map((a) => a.vehicleId)).size)
    const evs = eventsByDay.get(day) ?? []
    push(day, 'new_subscriptions', evs.filter((e) => e.eventType === 'SUBSCRIPTION_CREATED').length)
    push(day, 'activated_subscriptions', evs.filter(isActivation).length)
    push(day, 'deactivated_subscriptions', evs.filter(isDeactivation).length)
    push(day, 'reactivated_subscriptions', evs.filter((e) => e.eventType === 'SUBSCRIPTION_REACTIVATED' && isActivation(e)).length)
    const ch = chargesByDay.get(day) ?? []
    push(day, 'charge_attempts', ch.length)
    push(day, 'successful_charges', ch.filter((c) => c.status === 'SUCCESS').length)
    push(day, 'failed_charges', ch.filter((c) => c.status === 'FAILED').length)
    push(day, 'unique_charged_subscriptions', new Set(ch.filter((c) => c.status === 'SUCCESS').map((c) => c.subscriptionId)).size)
  })
  return out
}

const cache = new Map()

/** Memoized generator: refresh re-reads from the service, it never regenerates with a new seed. */
export function getDemoDataset(config) {
  const key = `${config.seed}|${config.version}|${config.from}|${config.to}|${config.baseUsers}`
  let ds = cache.get(key)
  if (!ds) cache.set(key, (ds = generateDemoDataset(config)))
  return ds
}
