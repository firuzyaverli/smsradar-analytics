import { ERROR_CODE_LABELS } from '../registry/labels'
import { eachDay } from '../utils/dates'
import { assignEventIds, CHARGE_AMOUNTS, chargeLogOf, datasetOf, fullBaseGeneratedAt, fullKeyOf } from './generator'

/**
 * The full demo base kept in the browser (17.12.2026): generating it takes seconds at every page open,
 * reading it back a fraction of that. Only what cannot be derived is stored, as compact columns
 * (~10 MB instead of ~150 MB of objects); IDs, texts and object links are put together again.
 * One record: another day, data version or build (`stamp`) replaces it. Any failure → the base is
 * generated as before. The real backend makes this file unnecessary.
 */
const DB_NAME = 'smsradar-demo-base'
const STORE = 'base'
const RECORD = 'full'
/** A store that does not answer (blocked by another tab) is not waited for longer than this. */
const OPEN_TIMEOUT_MS = 1500

const secondsOf = (iso) => Date.parse(iso) / 1000

const twoDigits = Array.from({ length: 60 }, (_, n) => String(n).padStart(2, '0'))
const utcDates = new Map()
/** Seconds since 1970 → the toISOString text. */
function isoOf(seconds) {
  const day = Math.floor(seconds / 86_400)
  let date = utcDates.get(day)
  if (date === undefined) utcDates.set(day, (date = new Date(day * 86_400_000).toISOString().slice(0, 11)))
  const t = seconds - day * 86_400
  return `${date}${twoDigits[Math.floor(t / 3600)]}:${twoDigits[Math.floor(t / 60) % 60]}:${twoDigits[t % 60]}.000Z`
}

/** A column of few distinct values: { codes, values }. */
function packColumn(rows, get) {
  const values = []
  const codeOf = new Map()
  const codes = Uint8Array.from(rows, (row) => {
    const v = get(row) ?? null
    let code = codeOf.get(v)
    if (code === undefined) {
      codeOf.set(v, (code = values.length))
      values.push(v)
    }
    return code
  })
  return { codes, values }
}
const at = (column, i) => column.values[column.codes[i]]

/** The base as compact columns (structured-cloneable). */
export function packBase(full) {
  const { subStates, changedByDay } = full.parts
  const userIndex = new Map(full.users.map((u, i) => [u.userId, i]))
  const subIndex = new Map(subStates.map((s, i) => [s.sub.subscriptionId, i]))
  const subsOf = (rows) => Int32Array.from(rows, (x) => subIndex.get(x.subscriptionId))
  const { subscriptionEvents: events, vehicleAdditions: additions, charges, chargeLog } = full
  const logged = new Map()
  for (const c of chargeLog) logged.set(c.transactionId, (logged.get(c.transactionId) ?? 0) + 1)
  const changed = Int32Array.from(changedByDay.flat())
  return {
    users: full.users,
    autoReports: full.autoReports,
    subs: {
      ids: subStates.map((s) => s.sub.subscriptionId),
      user: Int32Array.from(subStates, (s) => userIndex.get(s.sub.userId)),
      service: packColumn(subStates, (s) => s.sub.service),
      kind: packColumn(subStates, (s) => s.sub.object.kind),
      objectIds: subStates.map((s) => s.sub.object.id),
      displays: subStates.map((s) => s.sub.object.display),
      createdAt: Uint32Array.from(subStates, (s) => secondsOf(s.sub.createdAt)),
      initialCode: Uint8Array.from(subStates, (s) => s.initialCode),
      activeBefore: Uint8Array.from(subStates, (s) => (s.activeBefore ? 1 : 0)),
    },
    // per day: which subscriptions changed, and their status code from that day on
    changes: {
      perDay: changedByDay.map((list) => list.length),
      sub: changed,
      code: Uint8Array.from(changedByDay.flatMap((list, day) => list.map((k) => subStates[k].statusByDay[day]))),
    },
    events: {
      sub: subsOf(events),
      type: packColumn(events, (e) => e.eventType),
      previous: packColumn(events, (e) => e.previousStatus),
      status: packColumn(events, (e) => e.status),
      by: packColumn(events, (e) => e.initiatedBy),
      at: Uint32Array.from(events, (e) => secondsOf(e.occurredAt)),
    },
    additions: {
      sub: subsOf(additions),
      plates: additions.map((v) => v.plate),
      status: packColumn(additions, (v) => v.status),
      type: packColumn(additions, (v) => v.additionType),
      at: Uint32Array.from(additions, (v) => secondsOf(v.addedAt)),
    },
    charges: {
      sub: subsOf(charges),
      status: packColumn(charges, (c) => c.status),
      method: packColumn(charges, (c) => c.method),
      error: packColumn(charges, (c) => c.errorCode),
      at: Uint32Array.from(charges, (c) => secondsOf(c.chargedAt)),
      repeated: Uint8Array.from(charges, (c) => logged.get(c.transactionId) - 1),
    },
  }
}

/** The full base from its columns — equal to the generated one. */
export function unpackBase(config, p) {
  const { users, autoReports } = p
  const days = eachDay(config.from, config.to)
  const statuses = new Uint8Array(p.subs.ids.length * days.length)
  const subStates = p.subs.ids.map((subscriptionId, i) => {
    const initialCode = p.subs.initialCode[i]
    const statusByDay = statuses.subarray(i * days.length, (i + 1) * days.length)
    if (initialCode) statusByDay.fill(initialCode)
    return {
      sub: {
        subscriptionId,
        userId: users[p.subs.user[i]].userId,
        service: at(p.subs.service, i),
        object: { kind: at(p.subs.kind, i), id: p.subs.objectIds[i], display: p.subs.displays[i] },
        createdAt: isoOf(p.subs.createdAt[i]),
      },
      index: i,
      initialCode,
      activeBefore: p.subs.activeBefore[i] === 1,
      statusByDay,
    }
  })
  let n = 0
  const changedByDay = p.changes.perDay.map((count, day) => {
    const list = Array.from(p.changes.sub.subarray(n, n + count))
    list.forEach((k, i) => subStates[k].statusByDay.fill(p.changes.code[n + i], day))
    n += count
    return list
  })
  const userOf = (i) => users[p.subs.user[i]]

  const events = Array.from(p.events.sub, (k, i) => ({
    eventId: '',
    subscriptionId: subStates[k].sub.subscriptionId,
    userId: subStates[k].sub.userId,
    maskedPhone: userOf(k).maskedPhone,
    service: subStates[k].sub.service,
    object: subStates[k].sub.object,
    eventType: at(p.events.type, i),
    previousStatus: at(p.events.previous, i),
    status: at(p.events.status, i),
    occurredAt: isoOf(p.events.at[i]),
    initiatedBy: at(p.events.by, i),
  }))
  const vehicleAdditions = Array.from(p.additions.sub, (k, i) => ({
    eventId: '',
    vehicleId: subStates[k].sub.object.id,
    userId: subStates[k].sub.userId,
    maskedPhone: userOf(k).maskedPhone,
    plate: p.additions.plates[i],
    subscriptionId: subStates[k].sub.subscriptionId,
    platform: userOf(k).platform,
    status: at(p.additions.status, i),
    addedAt: isoOf(p.additions.at[i]),
    additionType: at(p.additions.type, i),
  }))
  assignEventIds(events, vehicleAdditions)
  const charges = Array.from(p.charges.sub, (k, i) => {
    const { subscriptionId, userId, service } = subStates[k].sub
    const c = {
      transactionId: '',
      subscriptionId,
      userId,
      maskedPhone: userOf(k).maskedPhone,
      service,
      status: at(p.charges.status, i),
      method: at(p.charges.method, i),
      chargedAt: isoOf(p.charges.at[i]),
      amount: CHARGE_AMOUNTS[service],
    }
    const errorCode = at(p.charges.error, i)
    if (errorCode) {
      c.errorCode = errorCode
      c.errorMessage = ERROR_CODE_LABELS[errorCode]
    }
    return c
  })
  const chargeLog = chargeLogOf(charges, (_c, i) => p.charges.repeated[i] > 0)
  return datasetOf({ config, generatedAt: fullBaseGeneratedAt(config), days, users, subStates, changedByDay, vehicleAdditions, events, chargeLog, charges, autoReports })
}

function openStore() {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), OPEN_TIMEOUT_MS)
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onerror = () => (clearTimeout(timer), reject(request.error))
    request.onsuccess = () => (clearTimeout(timer), resolve(request.result))
  })
}

const recordKeyOf = (config, stamp) => `${fullKeyOf(config)}|${stamp}`

/** The stored base of exactly this config and build, or null. */
export async function readStoredBase(config, stamp) {
  try {
    const db = await openStore()
    try {
      const record = await new Promise((resolve, reject) => {
        const request = db.transaction(STORE).objectStore(STORE).get(RECORD)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      return record?.key === recordKeyOf(config, stamp) ? unpackBase(config, record.base) : null
    } finally {
      db.close()
    }
  } catch {
    return null
  }
}

/** Keeps the base for the next opens (replaces the previous one). A full or blocked store is ignored. */
export async function storeBase(config, stamp, full) {
  try {
    const db = await openStore()
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).put({ key: recordKeyOf(config, stamp), base: packBase(full) }, RECORD)
        tx.oncomplete = resolve
        tx.onerror = tx.onabort = () => reject(tx.error)
      })
    } finally {
      db.close()
    }
  } catch {
    // the next open generates the base again
  }
}
