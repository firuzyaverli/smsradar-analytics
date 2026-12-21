import { ERROR_CODE_LABELS } from '../registry/labels'
import { METRICS } from '../registry/metrics'
import { addDays, calendarDateOf, diffDays, eachDay, zonedTimeToUtc } from '../utils/dates'
import { generateAutoReports, isSoldReport } from './autoReports'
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
]
const PHONE_PREFIXES = ['10', '50', '51', '55', '60', '70', '77', '99']
const PLATE_REGIONS = ['10', '77', '90', '99', '01', '20', '50', '85']
const PLATE_LETTERS = 'ABCDEFGHJKLMNPRSTUVXYZ'

/** Services where a user can have only one open (non-deleted) subscription at a time. */
export const SINGLE_SUBSCRIPTION_SERVICES = ['PREMIUM', 'EXAM']
/** Deaktiv / Ləğv edilib = deleted (a deactivated subscription is removed automatically). */
export const DELETED_STATUSES = ['INACTIVE', 'CANCELLED']

/** Subscription status ↔ the compact code of `statusByDay` (0 = no subscription that day). */
const STATUS_OF_CODE = [null, 'ACTIVE', 'INACTIVE', 'NO_BALANCE', 'PENDING', 'CANCELLED']
const STATUS_CODE = Object.fromEntries(STATUS_OF_CODE.map((s, code) => [s, code]).slice(1))
const ACTIVE_CODE = STATUS_CODE.ACTIVE
const CANCELLED_CODE = STATUS_CODE.CANCELLED
/** A subscription's daily draw at or above this changes nothing (per status code; see the daily lifecycle). */
const QUIET_FROM = STATUS_OF_CODE.map((s) => ({ ACTIVE: 0.007, INACTIVE: 0.022, NO_BALANCE: 0.022, PENDING: 0.1 })[s] ?? 0)
const DELETED_CODES = DELETED_STATUSES.map((s) => STATUS_CODE[s])
/** Service cards' "Balans yoxdur": no money taken (Gözləmədə waits for the balance too). */
const NO_BALANCE_CODES = [STATUS_CODE.NO_BALANCE, STATUS_CODE.PENDING]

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

/**
 * Silinib: a constant chance per day that an account is deleted (≈ 4% of the users by now). Nothing of
 * the base may depend on its last day: a day already shown never changes (user, 18.12.2026).
 */
const DAILY_ACCOUNT_DELETION = 0.00015

const BASELINE_STATUS = [
  ['ACTIVE', 70],
  ['INACTIVE', 15],
  ['NO_BALANCE', 7],
  ['CANCELLED', 5],
  ['PENDING', 3],
]

/** A charge either took the money (Uğurlu → Aktiv) or not (Uğursuz → Balans yoxdur); no other status exists. */
/**
 * Real system (user, 10.12.2026): a subscription is charged when its paid period ends, counted
 * from the (re)activation — Premium, İmtahan and every vehicle 1 AZN per 30 days, every license
 * (vəsiqə) 1 AZN per 90 days.
 */
export const PERIOD_DAYS = { PREMIUM: 30, EXAM: 30, VEHICLES: 30, LICENSES: 90 }
export const CHARGE_AMOUNTS = { PREMIUM: 1, EXAM: 1, VEHICLES: 1, LICENSES: 1 }
/**
 * Where the money is taken from: the SMSRadar virtual balance, the operator (mobile) balance, or
 * the card account when the user has added a card.
 */
const METHODS_WITH_CARD = [
  ['BANK_CARD', 80],
  ['VIRTUAL_BALANCE', 12],
  ['MOBILE_BALANCE', 8],
]
const METHODS_WITHOUT_CARD = [
  ['MOBILE_BALANCE', 75],
  ['VIRTUAL_BALANCE', 25],
]

const CHARGE_STATUS_WEIGHTS = [
  ['SUCCESS', 89],
  ['FAILED', 11],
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

/**
 * A local day in UTC: the second of the UTC day its midnight falls on and the two UTC dates it spans
 * (null when the offset changes that day). The base has hundreds of thousands of instants: their ISO
 * text is put together from this instead of a Date each.
 */
const utcDayCache = new Map()
function utcDayOf(date) {
  let day = utcDayCache.get(date)
  if (day === undefined) {
    const first = zonedTimeToUtc(date, 0)
    const whole = zonedTimeToUtc(date, 86_399).getTime() - first.getTime() === 86_399_000
    const start = first.toISOString()
    const utcDate = start.slice(0, 10)
    day = whole ? { offset: (first.getTime() - Date.parse(utcDate)) / 1000, dates: [utcDate, addDays(utcDate, 1)] } : null
    utcDayCache.set(date, day)
  }
  return day
}
const twoDigits = Array.from({ length: 60 }, (_, n) => String(n).padStart(2, '0'))

function instantOn(date, rng, minSecond = 0, maxSecond = 86_399) {
  const second = rng.int(minSecond, maxSecond)
  const day = utcDayOf(date)
  if (!day) return zonedTimeToUtc(date, second).toISOString()
  let t = day.offset + second
  const utcDate = t < 86_400 ? day.dates[0] : day.dates[1]
  if (t >= 86_400) t -= 86_400
  return `${utcDate}T${twoDigits[Math.floor(t / 3600)]}:${twoDigits[Math.floor(t / 60) % 60]}:${twoDigits[t % 60]}.000Z`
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
  registeredAt,
) {
  const rng = createRng((config.seed ^ Math.imul(Number(userId), 0x9e3779b1)) >>> 0)
  // Two former per-user product statuses (now taken from the subscriptions): still drawn, so
  // the fields below keep their values.
  rng.weighted(PRODUCT_STATUS_WEIGHTS)
  rng.weighted(PRODUCT_STATUS_WEIGHTS)
  // Silinib: the day the account is deleted, drawn without looking at the data's last day; a later one
  // has not happened yet. The "Ümumi istifadəçilər" chart splits each month-end into Aktiv / Deaktiv by it.
  const regDay = calendarDateOf(registeredAt)
  const daysUntil = Math.floor(-Math.log(1 - rng.next()) / DAILY_ACCOUNT_DELETION)
  const deleted = daysUntil <= diffDays(regDay, config.to)
  const deletedOn = deleted ? addDays(regDay, daysUntil) : null
  // The moment of the deletion (user, 10.12.2026): every subscription of the user is deleted then.
  const deletedAt = deleted ? instantOn(deletedOn, rng, deletedOn === regDay ? Math.min(secondsOfDay(registeredAt) + 60, 86_399) : 0, 86_399) : null
  return {
    operator: operatorOf(phone),
    accountStatus: deleted ? 'DELETED' : 'ACTIVE',
    deletedOn,
    deletedAt,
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
  const vehicleAdditions = []
  const knownVehicles = []
  const subStates = []
  // Subscriptions that can still change, in creation order (= the order of subStates). A deleted
  // one (Ləğv) or one of a deleted account never changes and draws nothing: it leaves the daily
  // loop and its remaining days are filled at once (the draws, so the data, stay the same).
  const running = []
  // What the daily loop reads of each subscription (by its index in subStates), as compact arrays: it
  // passes over every running subscription every day, and almost all of them do not change.
  const maxSubs = config.baseUsers * 6 + days.length * DAILY_NEW_SUBSCRIPTIONS[1]
  const codeNow = new Uint8Array(maxSubs) // status code now
  const chargeDay = new Int32Array(maxSubs) // day index of the next charge
  const ownerGone = new Int32Array(maxSubs) // day index its owner's account is deleted on
  const NEVER = 0x3fffffff
  // Days on which an account is deleted.
  const deletionDays = new Set()
  // Per interval day: indexes of the subscriptions whose status differs from the day before (or new).
  const changedByDay = days.map(() => [])
  const singleSubs = new Map()
  const subscriptionEvents = []
  const charges = []
  // Attempts the log holds twice (the same transactionId): the lists count them once.
  const repeated = new Set()

  const newUser = (registeredAt) => {
    const userId = String(nextUserId++)
    const phone = maskedPhone(rng)
    const user = {
      userId,
      maskedPhone: phone,
      platform: rng.weighted(PLATFORM_WEIGHTS),
      registeredAt,
      ...accountFields(config, userId, phone, registeredAt),
      cardFrom: null,
      cardUntil: null,
      cardFirstAt: null,
      // Every card period { from, until } (until = removed that day; null = still on).
      cardPeriods: [],
    }
    users.push(user)
    if (user.deletedOn) deletionDays.add(user.deletedOn)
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
    // An account deleted before the interval: its subscriptions were deleted with it (created before).
    if (createdDayIndex < 0 && user.deletedOn && user.deletedOn < config.from) {
      initialStatus = 'CANCELLED'
      if (createdAt >= user.deletedAt) createdAt = new Date(Math.floor((Date.parse(user.registeredAt) + Date.parse(user.deletedAt)) / 2000) * 1000).toISOString()
    }
    const sub = {
      subscriptionId: String(nextSubscriptionId++),
      userId: user.userId,
      service,
      object,
      createdAt,
    }
    const state = {
      sub,
      owner: user,
      maskedPhone: user.maskedPhone,
      status: initialStatus,
      everActive,
      index: subStates.length,
      // Status before the interval (baseline subscriptions); 0 for the ones created in it.
      initialCode: createdDayIndex < 0 ? STATUS_CODE[initialStatus] : 0,
      // Was it ever Aktiv before the interval? Read by the history (mock/history.js).
      activeBefore: createdDayIndex < 0 && everActive,
      createdDayIndex,
      // Status code (STATUS_OF_CODE) at the end of each interval day; 0 = not created yet. Compact: the
      // base has tens of thousands of subscriptions × hundreds of days. A change fills the rest of the days.
      statusByDay: new Uint8Array(days.length),
    }
    if (createdDayIndex < 0) state.statusByDay.fill(state.initialCode)
    codeNow[state.index] = STATUS_CODE[initialStatus]
    // Real system: charged every 30 days from the (re)activation; a subscription open before the
    // interval has its next charge somewhere in the first 30 days.
    chargeDay[state.index] = createdDayIndex < 0 ? rng.int(0, PERIOD_DAYS[service] - 1) : NEVER
    ownerGone[state.index] = user.deletedOn ? diffDays(config.from, user.deletedOn) : NEVER
    subStates.push(state)
    running.push(state.index)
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
      eventId: '', // assigned at the end, in time order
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
    codeNow[s.index] = STATUS_CODE[status]
    s.lastAt = at
  }

  const serviceObject = (service, user) => {
    switch (service) {
      case 'LICENSES': {
        const id = String(nextLicenseId++)
        // the whole number (user, 17.12.2026); its first half from the id, so the main PRNG sequence is unchanged
        const half = (n) => String(n).padStart(4, '0')
        return { kind: 'LICENSE', id, display: `AZE ${half(Math.floor(hash01(`license|${id}`) * 10_000))}${half(rng.int(0, 9999))}` }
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
      status: s.status,
      addedAt: s.sub.createdAt,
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
    if (rng.chance(0.35)) {
      user.cardFrom = user.cardFirstAt = beforeInterval(regDay, rng.int(0, 30))
      user.cardPeriods.push({ from: user.cardFrom, until: null })
    }
    const vehicleCount = rng.weighted([
      [0, 35],
      [1, 45],
      [2, 15],
      [3, 5],
    ])
    for (let v = 0; v < vehicleCount; v++) {
      addVehicle(user, instantOn(beforeInterval(regDay, rng.int(0, 60)), rng), -1, undefined)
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

  /** Is the user's account still there on `day` (not deleted that day or before)? */
  const alive = (u, day) => !u.deletedOn || u.deletedOn > day

  days.forEach((day, dayIndex) => {
    // A deleted account does nothing any more (no card, subscription, vehicle).
    if (dayIndex === 0 || deletionDays.has(day)) {
      let n = 0
      for (const u of activeUsersPool) if (alive(u, day)) activeUsersPool[n++] = u
      activeUsersPool.length = n
    }
    // New registrations
    const newCount = rng.int(25, 60)
    for (let i = 0; i < newCount; i++) {
      // Registrations end by 23:00 so same-day activity can always follow the registration.
      const u = newUser(instantOn(day, rng, 0, 82_800))
      usersByDay[dayIndex]?.push(u)
      if (alive(u, day)) activeUsersPool.push(u)
    }
    /** Earliest second of `day` at which the user exists (registration time for today's users). */
    const after = (u) =>
      calendarDateOf(u.registeredAt) === day ? Math.min(secondsOfDay(u.registeredAt) + 60, 86_000) : 0
    const todays = usersByDay[dayIndex].filter((u) => alive(u, day))
    const pickUser = () => (todays.length > 0 && rng.chance(0.35) ? rng.pick(todays) : rng.pick(activeUsersPool))

    // Card changes
    for (let i = rng.int(5, 20); i > 0; i--) {
      const u = pickUser()
      if (!u.cardFrom || (u.cardUntil && u.cardUntil <= day)) {
        u.cardFrom = day
        u.cardUntil = null
        u.cardFirstAt ??= day
        u.cardPeriods.push({ from: day, until: null })
      }
    }
    for (let i = rng.int(0, 4); i > 0; i--) {
      const u = rng.pick(activeUsersPool)
      if (u.cardFrom && u.cardFrom < day && !u.cardUntil) {
        u.cardUntil = day
        u.cardPeriods[u.cardPeriods.length - 1].until = day
      }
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
        eventId: '',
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

    /**
     * One charge attempt of `s` at `chargedAt` (`status` forced, or drawn). Real system: the
     * status follows the charge — success keeps / makes it Aktiv for the next period (30 days;
     * licenses 90), a failed one (money not taken) makes it Balans yoxdur. 1 AZN per period.
     */
    const charge = (s, chargedAt, forced) => {
      const user = s.owner
      const hasCard = !!user.cardFrom && user.cardFrom <= day && (!user.cardUntil || user.cardUntil > day)
      const method = rng.weighted(hasCard ? METHODS_WITH_CARD : METHODS_WITHOUT_CARD)
      const status = forced ?? rng.weighted(CHARGE_STATUS_WEIGHTS)
      let errorCode
      if (status === 'FAILED') {
        errorCode =
          method === 'BANK_CARD'
            ? rng.pick(['CARD_EXPIRED', 'PAYMENT_DECLINED', 'NETWORK_ERROR', 'TIMEOUT'])
            : method === 'VIRTUAL_BALANCE'
              ? 'INSUFFICIENT_BALANCE'
              : rng.weighted([
                ['INSUFFICIENT_BALANCE', 80],
                ['OPERATOR_ERROR', 15],
                ['TIMEOUT', 5],
              ])
      }
      const attempt = {
        transactionId: '', // assigned at the end, in time order
        subscriptionId: s.sub.subscriptionId,
        userId: s.sub.userId,
        maskedPhone: s.maskedPhone,
        service: s.sub.service,
        status,
        method,
        chargedAt,
        amount: CHARGE_AMOUNTS[s.sub.service],
      }
      if (errorCode) {
        attempt.errorCode = errorCode
        attempt.errorMessage = ERROR_CODE_LABELS[errorCode]
      }
      charges.push(attempt)
      if (rng.chance(0.004)) repeated.add(attempt)
      if (status === 'SUCCESS') chargeDay[s.index] = dayIndex + PERIOD_DAYS[s.sub.service]
      return status
    }
    /** Made Aktiv only by a successful charge (first period, or the money came back). */
    const activate = (s, eventType, at) => {
      charge(s, at, 'SUCCESS')
      transition(s, eventType, 'ACTIVE', at)
    }

    // Daily lifecycle of every existing subscription: at most one transition per day.
    let kept = 0
    const firstOfToday = created.length ? created[0].index : NEVER // today's subscriptions have the last indexes
    for (const k of running) {
      const codeBefore = codeNow[k]
      const ownerAlive = ownerGone[k] > dayIndex
      // The one draw of an existing subscription's day; most days nothing happens to it.
      let r = 0
      if (ownerAlive && k < firstOfToday && codeBefore !== CANCELLED_CODE && !(codeBefore === ACTIVE_CODE && dayIndex >= chargeDay[k])) {
        r = rng.next()
        if (r >= QUIET_FROM[codeBefore]) {
          running[kept++] = k
          continue
        }
      }
      const s = subStates[k]
      const createdToday = k >= firstOfToday
      let notBefore = createdToday ? Math.min(secondsOfDay(s.sub.createdAt) + 60, 86_399) : 0
      const at = () => instantOn(day, rng, notBefore, 86_399)
      const owner = s.owner

      if (!ownerAlive) {
        // The account is deleted (user, 10.12.2026): at that moment every subscription of the
        // user is deleted (Ləğv edilib); afterwards nothing (no charge, no reactivation).
        if (owner.deletedOn === day && !DELETED_STATUSES.includes(s.status)) {
          const ms = Math.max(Date.parse(owner.deletedAt), s.lastAt ? Date.parse(s.lastAt) + 1000 : 0, Date.parse(s.sub.createdAt) + 1000)
          transition(s, 'SUBSCRIPTION_CANCELLED', 'CANCELLED', new Date(ms).toISOString())
        }
      } else if (createdToday) {
        if (rng.chance(0.85)) activate(s, 'SUBSCRIPTION_ACTIVATED', at())
      } else if (s.status === 'ACTIVE') {
        // The 30-day charge: money not taken → Balans yoxdur.
        let stoppedByCharge = false
        if (dayIndex >= chargeDay[k]) {
          const chargedAt = instantOn(day, rng, 0, 40_000)
          if (charge(s, chargedAt) === 'FAILED') {
            transition(s, 'SUBSCRIPTION_EXPIRED', 'NO_BALANCE', instantOn(day, rng, 40_001, 86_399)) // the paid 30 days ended
            stoppedByCharge = true
          } else {
            r = rng.next()
            notBefore = secondsOfDay(chargedAt) + 1 // charged today: it can only be stopped after that
          }
        }
        if (!stoppedByCharge) {
          // The user / admin stops it (deactivated, deleted ~5 minutes later = Ləğv edilib).
          if (r < 0.006) transition(s, 'SUBSCRIPTION_DEACTIVATED', 'INACTIVE', at())
          else if (r < 0.007) transition(s, 'SUBSCRIPTION_CANCELLED', 'CANCELLED', at())
        }
      } else if (s.status === 'INACTIVE' || s.status === 'NO_BALANCE') {
        // A deleted vehicle / license never comes back (Vəsiqələr: deleted ~5 minutes after
        // deactivation, user 14.12.2026) — it can only be added again, as a new subscription. Only
        // Balans yoxdur → Aktiv when the money comes.
        const restorable = !((s.sub.service === 'VEHICLES' || s.sub.service === 'LICENSES') && s.status === 'INACTIVE')
        if (r < 0.02 && restorable) {
          // A restored Premium/İmtahan subscription must not become a second open one.
          if (!hasOpenSingle(s.sub.userId, s.sub.service, s)) {
            // after another subscription of the user stopped today (never overlapping it)
            let from = notBefore
            for (const o of singleSubs.get(`${s.sub.userId}:${s.sub.service}`) ?? []) {
              if (o !== s && o.lastAt && calendarDateOf(o.lastAt) === day) from = Math.max(from, Math.min(secondsOfDay(o.lastAt) + 1, 86_399))
            }
            activate(s, s.everActive ? 'SUBSCRIPTION_REACTIVATED' : 'SUBSCRIPTION_ACTIVATED', instantOn(day, rng, from, 86_399))
          }
        } else if (r < 0.022 && restorable) {
          // Cancellation of an already inactive subscription: not a deactivation (previousStatus ≠ ACTIVE).
          transition(s, 'SUBSCRIPTION_CANCELLED', 'CANCELLED', at())
        }
      } else if (s.status === 'PENDING') {
        if (r < 0.1) activate(s, 'SUBSCRIPTION_ACTIVATED', at())
      }
      const code = codeNow[k]
      if (createdToday || code !== codeBefore) {
        s.statusByDay.fill(code, dayIndex)
        changedByDay[dayIndex].push(k)
      }
      if (code !== CANCELLED_CODE && ownerAlive) running[kept++] = k
    }
    running.length = kept
  })

  // ---- Time order and IDs -------------------------------------------------------------------
  // ISO instants of one format: code-point order = chronological (localeCompare is far slower).
  const byInstant = (get) => (a, b) => {
    const x = get(a)
    const y = get(b)
    return x < y ? -1 : x > y ? 1 : 0
  }
  subscriptionEvents.sort(byInstant((e) => e.occurredAt))
  vehicleAdditions.sort(byInstant((v) => v.addedAt))
  assignEventIds(subscriptionEvents, vehicleAdditions)
  charges.sort(byInstant((c) => c.chargedAt))
  const chargeLog = chargeLogOf(charges, (c) => repeated.has(c))
  // Avto hesabat payment attempts (one-time reports, not subscriptions): their own PRNG.
  const autoReports = generateAutoReports(config, users)

  return datasetOf({
    config,
    generatedAt: fullBaseGeneratedAt(config),
    days,
    users,
    subStates,
    changedByDay,
    vehicleAdditions,
    events: subscriptionEvents,
    chargeLog,
    charges,
    autoReports,
  })
}

export const fullBaseGeneratedAt = (config) => zonedTimeToUtc(config.referenceDate, 18 * 3600).toISOString()

/**
 * Running number within the Baku day: `(iso) => 'YYYYMMDD-000001'` for instants in time order
 * (one hour's date is reused: the offset is the same within an hour of the clock).
 */
function dayNumbering() {
  let lastHour = ''
  let day = ''
  const counters = new Map()
  return (iso) => {
    const hour = iso.slice(0, 13)
    if (hour !== lastHour) {
      lastHour = hour
      day = datePart(calendarDateOf(iso))
    }
    const n = (counters.get(day) ?? 0) + 1
    counters.set(day, n)
    return `${day}-${String(n).padStart(6, '0')}`
  }
}

/** Event IDs in time order over the status events and the vehicle additions (both sorted by time), set in place. */
export function assignEventIds(events, additions) {
  const next = dayNumbering()
  for (let i = 0, j = 0; i < events.length || j < additions.length; ) {
    const e = events[i]
    const v = additions[j]
    // at the same instant the status event comes first
    if (e && (!v || e.occurredAt <= v.addedAt)) {
      e.eventId = `EVT-${next(e.occurredAt)}`
      i++
    } else {
      v.eventId = `EVT-${next(v.addedAt)}`
      j++
    }
  }
}

/** Sets the transaction IDs of the attempts (sorted by time) and returns the log, where a repeated attempt is twice. */
export function chargeLogOf(charges, isRepeated) {
  const next = dayNumbering()
  const log = []
  charges.forEach((c, i) => {
    c.transactionId = `CHG-${next(c.chargedAt)}`
    log.push(c)
    if (isRepeated(c, i)) log.push({ ...c })
  })
  return log
}

/** The dataset object of a base (full, or cut at a moment): daily aggregates + lookups. */
export function datasetOf({ config, generatedAt, days, users, subStates, changedByDay, vehicleAdditions, events, chargeLog, charges, autoReports }) {
  const subById = new Map(subStates.map((s) => [s.sub.subscriptionId, s]))
  const dayIndexOf = new Map(days.map((d, i) => [d, i]))
  const premiumExamChanges = []
  // On first use: the live app reads them only from the base cut at the moment, never from the full one.
  let computed = null
  const daily = () =>
    (computed ??= computeDailyMetrics({
      config,
      generatedAt,
      days,
      users,
      subStates,
      changedByDay,
      premiumExamChanges,
      vehicleAdditions,
      events,
      charges,
      autoReports,
    }))

  const ds = {
    config,
    generatedAt,
    users,
    vehicleAdditions,
    subscriptions: subStates.filter((s) => s.exists !== false).map((s) => s.sub),
    subscriptionEvents: events,
    chargeLog,
    charges,
    autoReports,
    get dailyMetrics() {
      return daily().rows
    },
    // Users (registration), vehicle additions, status events and charges per Baku day (Map date → items).
    get entitiesByDay() {
      return daily().entitiesByDay
    },
    // Users who became / stopped being active in both Premium and İmtahan (per day; Ümumi panel monthly chart).
    get premiumExamChanges() {
      daily()
      return premiumExamChanges
    },
    statusOn(subscriptionId, date) {
      const i = dayIndexOf.get(date)
      if (i === undefined) return null
      return STATUS_OF_CODE[subById.get(subscriptionId)?.statusByDay[i] ?? 0]
    },
    snapshotsOn(date) {
      const i = dayIndexOf.get(date)
      if (i === undefined) return []
      const out = []
      for (const s of subStates) {
        const status = STATUS_OF_CODE[s.statusByDay[i]]
        if (status) out.push({ date, subscriptionId: s.sub.subscriptionId, userId: s.sub.userId, service: s.sub.service, status })
      }
      return out
    },
  }
  // the parts a cut at a moment starts from (not enumerable: not part of the data)
  Object.defineProperty(ds, 'parts', { value: { days, subStates, changedByDay, subById } })
  return ds
}

/**
 * The base as of a moment of its last day (user, 10.12.2026: the real panel is live — today holds
 * only what happened up to now). The day is drawn in full once (the same PRNG draws, so earlier
 * numbers never change as time passes); whatever lies at/after `cutoff` has not happened yet:
 * registrations, subscriptions, status changes, charges, vehicle additions, Avto hesabat payments.
 * A subscription changes status at most once a day, so a removed change leaves it at its status
 * of the day before. Cheap: lists are filtered and only the daily aggregates are recounted.
 */
function cutDemoDataset(full, cutoff) {
  const { days, subStates, changedByDay, subById } = full.parts
  const last = days.length - 1
  const before = (iso) => iso < cutoff
  const todayCode = new Map() // state → its status code at the cutoff (only the ones that change)
  for (const e of full.subscriptionEvents) {
    if (before(e.occurredAt)) continue
    const s = subById.get(e.subscriptionId)
    if (e.eventType === 'SUBSCRIPTION_CREATED') todayCode.set(s, 0) // not created yet
    else if (todayCode.get(s) !== 0) todayCode.set(s, STATUS_CODE[e.previousStatus])
  }
  const cutStates = subStates.map((s) => {
    if (!todayCode.has(s)) return s
    const statusByDay = s.statusByDay.slice()
    statusByDay[last] = todayCode.get(s)
    return { ...s, statusByDay, exists: s.sub.createdAt < cutoff }
  })
  const cutChanged = [...changedByDay]
  cutChanged[last] = changedByDay[last].filter((i) => cutStates[i].statusByDay[last] !== (last > 0 ? cutStates[i].statusByDay[last - 1] : cutStates[i].initialCode))
  const chargeLog = full.chargeLog.filter((c) => before(c.chargedAt))
  return datasetOf({
    config: full.config,
    generatedAt: cutoff,
    days,
    // an account deleted later today is not deleted yet
    users: full.users.filter((u) => before(u.registeredAt)).map((u) => (u.deletedAt && !before(u.deletedAt) ? { ...u, accountStatus: 'ACTIVE', deletedOn: null, deletedAt: null } : u)),
    subStates: cutStates,
    changedByDay: cutChanged,
    vehicleAdditions: full.vehicleAdditions.filter((v) => before(v.addedAt)),
    events: full.subscriptionEvents.filter((e) => before(e.occurredAt)),
    chargeLog,
    charges: full.charges.filter((c) => before(c.chargedAt)), // a repeated attempt has the same time
    autoReports: full.autoReports.filter((r) => before(r.attemptedAt)),
  })
}

/** Keeps the first attempt per transactionId (spec §5/§12.4). */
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
const VEHICLES_INDEX = SNAPSHOT_SERVICES.indexOf('VEHICLES')

function computeDailyMetrics({ config, generatedAt, days, users, subStates, changedByDay, premiumExamChanges, vehicleAdditions, events, charges, autoReports }) {
  const out = []
  const serviceOf = new Map(METRICS.map((m) => [m.key, m.service ?? '']))
  const push = (date, metricKey, value) => {
    // Snapshots are computed the next day at 00:05 Baku; the reference day is provisional (as of
    // the base's moment: the current minute in the live app).
    const updatedAt =
      date === config.referenceDate
        ? generatedAt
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
  const reportsByDay = byDay(autoReports, (r) => r.attemptedAt)

  // Resolved once and aligned by index (Intl calls and per-row lookups dominate generation time).
  const serviceIndex = Int8Array.from(subStates, (s) => SNAPSHOT_SERVICES.indexOf(s.sub.service))
  const userIndex = new Map(users.map((u, k) => [u.userId, k]))
  const subUser = Int32Array.from(subStates, (s) => userIndex.get(s.sub.userId) ?? -1)
  // Subscription snapshots are running counters: a day applies only the subscriptions whose status
  // changed that day (changedByDay), not every subscription again.
  const active = new Array(SNAPSHOT_SERVICES.length).fill(0)
  const inactive = new Array(SNAPSHOT_SERVICES.length).fill(0)
  const total = new Array(SNAPSHOT_SERVICES.length).fill(0)
  const noBalance = new Array(SNAPSHOT_SERVICES.length).fill(0)
  // Premium + İmtahan aktiv: per user the active Premium / İmtahan subscriptions; `both` = users with both.
  const activePremium = new Int16Array(users.length)
  const activeExam = new Int16Array(users.length)
  let both = 0
  const isBoth = (u) => activePremium[u] > 0 && activeExam[u] > 0
  // Users whose Premium / İmtahan changed today → were they "both active" before the day?
  const touched = new Map()
  // Premium / İmtahan count USERS by their last status (user, 09.12.2026 — the same on every page):
  // per user the subscriptions that exist and the open ones (Aktiv / Balans yoxdur / Gözləmədə).
  // Ümumi = users with a subscription; Deaktiv = users whose subscriptions are all deleted.
  // Aktiv / Balans yoxdur stay per subscription — a user has at most one open one.
  const userSubs = { [PREMIUM_INDEX]: new Int16Array(users.length), [EXAM_INDEX]: new Int16Array(users.length) }
  const userOpen = { [PREMIUM_INDEX]: new Int16Array(users.length), [EXAM_INDEX]: new Int16Array(users.length) }
  const userState = (x, u) => (userSubs[x][u] <= 0 ? 0 : userOpen[x][u] > 0 ? 1 : 2) // none / open / Deaktiv
  const apply = (k, code, sign) => {
    if (!code) return
    const x = serviceIndex[k]
    const deleted = code === DELETED_CODES[0] || code === DELETED_CODES[1]
    const userUnit = (x === PREMIUM_INDEX || x === EXAM_INDEX) && subUser[k] >= 0
    if (userUnit) {
      const u = subUser[k]
      const before = userState(x, u)
      userSubs[x][u] += sign
      if (!deleted) userOpen[x][u] += sign
      const after = userState(x, u)
      if (before !== after) {
        total[x] += (after ? 1 : 0) - (before ? 1 : 0)
        inactive[x] += (after === 2 ? 1 : 0) - (before === 2 ? 1 : 0)
      }
      if (deleted) return
    } else if (deleted) inactive[x] += sign // Deaktiv = Deaktiv + Ləğv edilib (Avtomobillər: "Silinən")
    // Avtomobillər only: a deactivated vehicle is deleted from the real DB → not in the total,
    // Ümumi = Aktiv + Balans yoxdur; its *_inactive = "Silinən", every vehicle deleted so far
    // (user, 12.12.2026). Vəsiqələr counts every status (Aktiv + Balans yoxdur + Deaktiv).
    if (deleted && x === VEHICLES_INDEX) return
    if (code === NO_BALANCE_CODES[0] || code === NO_BALANCE_CODES[1]) noBalance[x] += sign // Gözləmədə = waits for money
    if (!userUnit) total[x] += sign
    if (code !== ACTIVE_CODE) return
    active[x] += sign
    if (x !== PREMIUM_INDEX && x !== EXAM_INDEX) return
    const u = subUser[k]
    const before = isBoth(u)
    if (!touched.has(u)) touched.set(u, before)
    if (x === PREMIUM_INDEX) activePremium[u] += sign
    else activeExam[u] += sign
    both += (isBoth(u) ? 1 : 0) - (before ? 1 : 0)
  }

  // The state before the interval: the baseline subscriptions' statuses (no change of a day).
  subStates.forEach((s, k) => apply(k, s.initialCode, 1))
  touched.clear()

  // Users / card customers up to a day: running totals of registrations / first cards per day.
  let usersTotal = 0
  // Deaktiv istifadəçilər: accounts deleted (Silinib) by the end of the day; Aktiv = total − deleted.
  let usersDeleted = 0
  let cardCustomers = 0
  const registeredOn = new Map()
  const deletedOn = new Map()
  const firstCardOn = new Map()
  // Aktiv kart: users with a card on at the end of the day; Silinmiş = Ümumi (ever added) − Aktiv.
  let cardsOn = 0
  const cardDelta = new Map()
  const bump = (m, d, by = 1) => m.set(d, (m.get(d) ?? 0) + by)
  users.forEach((u) => {
    const reg = calendarDateOf(u.registeredAt)
    if (reg < days[0]) usersTotal++
    else bump(registeredOn, reg)
    if (u.deletedOn && u.deletedOn < days[0]) usersDeleted++
    else if (u.deletedOn) bump(deletedOn, u.deletedOn)
    // Kart müştəriləri: added a card by the end of the day (cumulative, as on Ümumi statistika).
    if (u.cardFirstAt && u.cardFirstAt < days[0]) cardCustomers++
    else if (u.cardFirstAt) bump(firstCardOn, u.cardFirstAt)
    for (const p of u.cardPeriods) {
      if (p.from < days[0]) cardsOn++
      else bump(cardDelta, p.from)
      if (p.until && p.until < days[0]) cardsOn--
      else if (p.until) bump(cardDelta, p.until, -1)
    }
  })

  // Loto şansları: running total of successful Premium payments (one chance each).
  let lottery = 0
  // …and the users who have at least one chance (= Ümumi statistika "Loto şansları" list, user 14.12.2026)
  const lotteryUsers = new Set()
  // Avto hesabat: sold reports (successful payments) up to the day, the history before `from` included.
  const sold = { AZN_3: 0, AZN_6: 0 }
  for (const r of autoReports) if (isSoldReport(r) && calendarDateOf(r.attemptedAt) < days[0]) sold[r.package]++

  days.forEach((day, i) => {
    for (const k of changedByDay[i]) {
      const codes = subStates[k].statusByDay
      apply(k, i > 0 ? codes[i - 1] : subStates[k].initialCode, -1)
      apply(k, codes[i], 1)
    }
    // Premium + İmtahan: a user who became (or stopped being) active in both by the end of the day.
    for (const [u, before] of touched) {
      if (isBoth(u) !== before) premiumExamChanges.push({ date: day, userId: users[u].userId, change: before ? 'STOPPED' : 'STARTED' })
    }
    touched.clear()
    SNAPSHOT_SERVICES.forEach((service, x) => {
      const p = prefix[service]
      push(day, `${p}_active`, active[x] ?? 0)
      push(day, `${p}_no_balance`, noBalance[x] ?? 0)
      push(day, `${p}_inactive`, inactive[x] ?? 0)
      push(day, `${p}_total`, total[x] ?? 0)
    })

    // Customer snapshots
    usersTotal += registeredOn.get(day) ?? 0
    cardCustomers += firstCardOn.get(day) ?? 0
    usersDeleted += deletedOn.get(day) ?? 0
    push(day, 'users_total', usersTotal)
    push(day, 'users_active', usersTotal - usersDeleted)
    push(day, 'users_inactive', usersDeleted)
    push(day, 'card_customers_total', cardCustomers)
    cardsOn += cardDelta.get(day) ?? 0
    push(day, 'card_customers_active', cardsOn)
    push(day, 'card_customers_deleted', cardCustomers - cardsOn)
    // Avto hesabat: the day's payment attempts (flows) and the reports sold up to its end (cumulative).
    const reports = reportsByDay.get(day) ?? []
    const daySold = reports.filter(isSoldReport)
    for (const r of daySold) sold[r.package]++
    push(day, 'auto_report_azn3', sold.AZN_3)
    push(day, 'auto_report_azn6', sold.AZN_6)
    push(day, 'auto_report_total', sold.AZN_3 + sold.AZN_6)
    push(day, 'auto_report_attempts', reports.length)
    push(day, 'auto_report_successful', daySold.length)
    push(day, 'auto_report_failed', reports.length - daySold.length)
    for (const [pkg, suffix] of [['AZN_3', 'azn3'], ['AZN_6', 'azn6']]) {
      const ofPkg = reports.filter((r) => r.package === pkg)
      const okOfPkg = ofPkg.filter(isSoldReport).length
      push(day, `auto_report_successful_${suffix}`, okOfPkg)
      push(day, `auto_report_failed_${suffix}`, ofPkg.length - okOfPkg)
    }
    const chances = (chargesByDay.get(day) ?? []).filter(isLotteryChance)
    lottery += chances.length
    for (const c of chances) lotteryUsers.add(c.userId)
    push(day, 'lottery_chances_total', lottery)
    push(day, 'lottery_users_total', lotteryUsers.size)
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
  return { rows: out, entitiesByDay: { users: usersByDay, additions: additionsByDay, events: eventsByDay, charges: chargesByDay } }
}

const cache = new Map()
/** Key of a full base: the same key = the same data (as long as the generator's code is the same). */
export const fullKeyOf = (config) => `${config.seed}|${config.version}|${config.from}|${config.to}|${config.baseUsers}`
/** Puts a full base read from the browser's store (baseStore.js) in place of generating it. */
export const setStoredBase = (config, full) => cache.set(fullKeyOf(config), full)

/** Memoized generator: refresh re-reads from the service, it never regenerates with a new seed. */
export function getDemoDataset(config) {
  const fullKey = fullKeyOf(config)
  let full = cache.get(fullKey)
  if (!full) cache.set(fullKey, (full = generateDemoDataset(config)))
  const cutoff = cutoffOf(config)
  if (!cutoff) return full
  // a live base is cut again as time passes: keep only the latest few moments
  const key = demoKeyOf(config)
  let ds = cutCache.get(key)
  if (!ds) {
    if (cutCache.size >= 3) cutCache.delete(cutCache.keys().next().value)
    cutCache.set(key, (ds = cutDemoDataset(full, cutoff)))
  }
  return ds
}
const cutCache = new Map()

/** Cache key of a DEMO base (with its current moment, when it is cut there). */
export const demoKeyOf = (config) => `${config.seed}|${config.version}|${config.from}|${config.to}|${config.baseUsers}|${cutoffOf(config) ?? ''}`

/**
 * The moment the base is cut at (ISO) — only when `config.cutoffAt` falls on the data's last day
 * (today); otherwise the last day is complete.
 */
export function cutoffOf(config) {
  if (!config.cutoffAt) return null
  const at = new Date(config.cutoffAt)
  return calendarDateOf(at) === config.to ? at.toISOString() : null
}
