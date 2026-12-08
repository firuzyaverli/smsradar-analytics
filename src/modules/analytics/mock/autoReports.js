import { ERROR_CODE_LABELS } from '../registry/labels'
import { addDays, calendarDateOf, zonedTimeToUtc } from '../utils/dates'
import { createRng } from './prng'

/**
 * Avto hesabat: a one-time paid report on a car's history (a kind of
 * car fax) — NOT a subscription. The user picks a car, pays 3 AZN or 6 AZN once and gets the
 * report. A user can check any number of cars. Every payment attempt is a row:
 *   { transactionId, userId, maskedPhone, package: 'AZN_3' | 'AZN_6', amount, plate,
 *     status: 'SUCCESS' | 'FAILED', errorCode?, errorMessage?, attemptedAt }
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
/** After a failed attempt the user tries again this often (at most 3 attempts per report). */
const RETRY_RATE = 0.55
const MAX_ATTEMPTS = 3

const PLATE_REGIONS = ['10', '77', '90', '99', '01', '20', '50', '85']
const PLATE_LETTERS = [...'ABCDEFGHJKLMNPRSTUVXYZ']

const plateOf = (rng) => `${rng.pick(PLATE_REGIONS)}-${rng.pick(PLATE_LETTERS)}${rng.pick(PLATE_LETTERS)}-${String(rng.int(1, 999)).padStart(3, '0')}`

/** Poisson draw (Knuth) — λ stays small here (≤ ~30). */
function poisson(rng, lambda) {
  if (lambda <= 0) return 0
  const limit = Math.exp(-lambda)
  let k = 0
  let p = rng.next()
  while (p > limit) {
    k += 1
    p *= rng.next()
  }
  return k
}

/**
 * Report payment attempts of every user, from registration up to the end of `config.to`
 * (the whole history, like the subscription history), chronological, with transaction IDs.
 */
export function generateAutoReports(config, users) {
  const endMs = zonedTimeToUtc(addDays(config.to, 1)).getTime() - 1000
  const out = []
  for (const u of users) {
    const rng = createRng((config.seed ^ Math.imul(Number(u.userId) + 7919, 0x85ebca6b)) >>> 0)
    const startMs = Date.parse(u.registeredAt) + 60_000
    if (startMs >= endMs) continue
    const span = endMs - startMs
    const intents = []
    if (rng.chance(AT_REGISTRATION)) intents.push(startMs + Math.floor(rng.next() * Math.min(span, 3 * DAY_MS)))
    const rate = rng.weighted(BUYER_RATES)
    for (let n = poisson(rng, (rate * span) / DAY_MS); n > 0; n--) intents.push(startMs + Math.floor(rng.next() * span))
    intents.sort((a, b) => a - b)
    for (const at of intents) {
      const pkg = rng.weighted(PACKAGE_WEIGHTS)
      const plate = plateOf(rng)
      let t = at
      for (let attempt = 1; attempt <= MAX_ATTEMPTS && t <= endMs; attempt++) {
        const ok = rng.chance(SUCCESS_RATE)
        const errorCode = ok ? null : rng.weighted(ERROR_WEIGHTS)
        out.push({
          userId: u.userId,
          maskedPhone: u.maskedPhone,
          package: pkg,
          amount: AUTO_REPORT_PRICES[pkg],
          plate,
          status: ok ? 'SUCCESS' : 'FAILED',
          ...(errorCode ? { errorCode, errorMessage: ERROR_CODE_LABELS[errorCode] } : {}),
          attemptedAt: new Date(Math.floor(t / 1000) * 1000).toISOString(),
        })
        if (ok || !rng.chance(RETRY_RATE)) break
        t += rng.int(60, 3600) * 1000
      }
    }
  }
  out.sort((a, b) => a.attemptedAt.localeCompare(b.attemptedAt) || a.userId.localeCompare(b.userId))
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
