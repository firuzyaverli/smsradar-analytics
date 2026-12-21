import { ERROR_CODE_LABELS } from '../registry/labels'
import { addDays, calendarDateOf, zonedTimeToUtc } from '../utils/dates'
import { createRng } from './prng'

/**
 * Avto hesabat: a one-time paid report on a car's history (a kind of
 * car fax) — NOT a subscription. The user picks a car, pays 3 AZN or 6 AZN once and gets the
 * report. A user can check any number of cars. Every payment attempt is a row:
 *   { transactionId, userId, maskedPhone, package: 'AZN_3' | 'AZN_6', amount, plate,
 *     method: 'VIRTUAL_BALANCE' | 'MOBILE_BALANCE' | 'BANK_CARD', status: 'SUCCESS' | 'FAILED', errorCode?, errorMessage?, attemptedAt }
 * SUCCESS = the money was taken and the report was given; FAILED = it was not (a failed
 * attempt may be retried — the retry is a new row).
 *
 * Generated from a separate per-user PRNG, so adding it never shifts the main sequence: every
 * other panel's number stays the same.
 */

export const AUTO_REPORT_PRICES = { AZN_3: 3, AZN_6: 6 }

const DAY_MS = 86_400_000

/** Most users never buy a report; some check a car now and then; a few (dealers) check many. */
const BUYER_RATES = [
  [0, 70],
  [0.006, 24],
  [0.03, 6],
]
/** Share of new users who check a car within the first days (often why they registered). */
const AT_REGISTRATION = 0.1
const PACKAGE_WEIGHTS = [
  ['AZN_3', 65],
  ['AZN_6', 35],
]
const SUCCESS_RATE = 0.84
const ERROR_WEIGHTS = [
  ['INSUFFICIENT_BALANCE', 55],
  ['PAYMENT_DECLINED', 20],
  ['CARD_EXPIRED', 10],
  ['OPERATOR_ERROR', 8],
  ['TIMEOUT', 7],
]
/**
 * Where the money is taken from (user, 21.12.2026), like the subscription charges: the card only
 * while the user has one that day, else the operator / SMSRadar virtual balance.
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
const hasCardOn = (user, day) => user.cardPeriods.some((p) => p.from <= day && (!p.until || p.until > day))
/** Errors each method can give; the first one replaces a drawn error the method cannot give. */
const METHOD_ERRORS = {
  BANK_CARD: ['PAYMENT_DECLINED', 'CARD_EXPIRED', 'TIMEOUT'],
  MOBILE_BALANCE: ['INSUFFICIENT_BALANCE', 'OPERATOR_ERROR', 'TIMEOUT'],
  VIRTUAL_BALANCE: ['INSUFFICIENT_BALANCE'],
}
/** After a failed attempt the user tries again this often (at most 3 attempts per report). */
const RETRY_RATE = 0.55
const MAX_ATTEMPTS = 3

const PLATE_REGIONS = ['10', '77', '90', '99', '01', '20', '50', '85']
const PLATE_LETTERS = [...'ABCDEFGHJKLMNPRSTUVXYZ']

const plateOf = (rng) => `${rng.pick(PLATE_REGIONS)}-${rng.pick(PLATE_LETTERS)}${rng.pick(PLATE_LETTERS)}-${String(rng.int(1, 999)).padStart(3, '0')}`

/**
 * Report payment attempts of every user, from registration up to the end of `config.to`
 * (the whole history, like the subscription history), chronological, with transaction IDs. The draws
 * go forward in time and never look at the end, so a longer base only adds attempts after it.
 */
export function generateAutoReports(config, users) {
  const endMs = zonedTimeToUtc(addDays(config.to, 1)).getTime() - 1000
  const out = []
  for (const u of users) {
    const rng = createRng((config.seed ^ Math.imul(Number(u.userId) + 7919, 0x85ebca6b)) >>> 0)
    // The methods have their own draws, so everything else of the reports stays the same.
    const methodRng = createRng((config.seed ^ Math.imul(Number(u.userId) + 15_731, 0x27d4eb2f)) >>> 0)
    const startMs = Date.parse(u.registeredAt) + 60_000
    // nothing after the account is deleted
    const userEndMs = u.deletedAt ? Math.min(endMs, Date.parse(u.deletedAt) - 1000) : endMs
    if (startMs >= userEndMs) continue
    const buy = (at) => {
      const pkg = rng.weighted(PACKAGE_WEIGHTS)
      const plate = plateOf(rng)
      let t = at
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const ok = rng.chance(SUCCESS_RATE)
        const drawnError = ok ? null : rng.weighted(ERROR_WEIGHTS)
        // drawn for every attempt, also past the end: a longer base keeps the earlier ones
        const method = methodRng.weighted(hasCardOn(u, calendarDateOf(new Date(t))) ? METHODS_WITH_CARD : METHODS_WITHOUT_CARD)
        const errorCode = drawnError && !METHOD_ERRORS[method].includes(drawnError) ? METHOD_ERRORS[method][0] : drawnError
        if (t <= userEndMs) out.push({
          userId: u.userId,
          maskedPhone: u.maskedPhone,
          package: pkg,
          amount: AUTO_REPORT_PRICES[pkg],
          plate,
          method,
          status: ok ? 'SUCCESS' : 'FAILED',
          ...(errorCode ? { errorCode, errorMessage: ERROR_CODE_LABELS[errorCode] } : {}),
          attemptedAt: new Date(Math.floor(t / 1000) * 1000).toISOString(),
        })
        if (ok || !rng.chance(RETRY_RATE)) break
        t += rng.int(60, 3600) * 1000
      }
    }
    if (rng.chance(AT_REGISTRATION)) buy(startMs + Math.floor(rng.next() * 3 * DAY_MS))
    const rate = rng.weighted(BUYER_RATES)
    // the next check of a car comes after a random (exponential) gap
    const next = (t) => t + Math.floor((-Math.log(1 - rng.next()) / rate) * DAY_MS)
    if (rate > 0) for (let t = next(startMs); t <= userEndMs; t = next(t)) buy(t)
  }
  // ISO instants / 6-digit ids: code-point order = localeCompare order, far faster.
  const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0)
  out.sort((a, b) => cmp(a.attemptedAt, b.attemptedAt) || cmp(a.userId, b.userId))
  const counters = new Map()
  return out.map((r) => {
    const d = calendarDateOf(r.attemptedAt).replaceAll('-', '')
    const n = (counters.get(d) ?? 0) + 1
    counters.set(d, n)
    return { transactionId: `RPT-${d}-${String(n).padStart(6, '0')}`, ...r }
  })
}

/** A successful report payment (= a sold report). */
export const isSoldReport = (r) => r.status === 'SUCCESS'
