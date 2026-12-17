import {
  AUTO_REPORT_FILTERS,
  CARD_FILTERS,
  CHARGE_METHODS,
  CHARGE_STATUSES,
  DATASET_IDS,
  EVENT_INITIATORS,
  isOneOf,
  LOTTERY_FILTERS,
  PLATFORMS,
  SERVICE_FILTERS,
  SERVICES,
  SUBSCRIPTION_EVENT_TYPES,
  USER_ACCOUNT_STATUSES,
  VEHICLE_SERVICE_FILTERS,
  VEHICLE_STATUSES,
} from '../registry/enums'
import { DEMO_CONFIG } from '../mock/config'
import { demoHistoryFrom } from '../mock/generator'
import { isValidCalendarDate, isWithin } from './dates'

/**
 * URL filter state (spec §9). The URL is the source of truth for structured filters.
 * Every parameter is validated per page; invalid or unknown parameters are dropped
 * (→ page default). Free text search, phone, DQN and permission overrides are never
 * read from or written to the URL.
 */

export const PAGE_IDS = ['dashboard', 'users', 'vehicles', 'subscriptions', 'events', 'charges', 'lifecycle', 'chargeAnalytics']

/** The default dataset is left out of the URL. */
const DEFAULT_DATASETS = new Set(['demo'])

export const PAGE_SIZES = [10, 20, 50, 100]
export const DEFAULT_PAGE_SIZE = 20
const ID_RE = /^[A-Za-z0-9-]{1,40}$/

const enumOf =
  (values) =>
  (v) =>
    isOneOf(values, v)
const idValidator = (v) => ID_RE.test(v)
const positiveInt = (v) => /^[1-9]\d{0,5}$/.test(v)
const pageSizeValidator = (v) => PAGE_SIZES.includes(Number(v)) && /^\d+$/.test(v)
const sortOrderValidator = enumOf(['asc', 'desc'])

const PAGED = {
  page: positiveInt,
  pageSize: pageSizeValidator,
  sortOrder: sortOrderValidator,
}

/** Allowed parameters per page with their validators. */
export const PAGE_PARAMS = {
  dashboard: {},
  users: {
    view: enumOf(['list', 'log']),
    regFrom: isValidCalendarDate,
    regTo: isValidCalendarDate,
    vehicles: enumOf(VEHICLE_SERVICE_FILTERS),
    licenses: enumOf(SERVICE_FILTERS),
    exam: enumOf(SERVICE_FILTERS),
    premium: enumOf(SERVICE_FILTERS),
    report: enumOf(AUTO_REPORT_FILTERS),
    lottery: enumOf(LOTTERY_FILTERS),
    card: enumOf(CARD_FILTERS),
    status: enumOf(USER_ACCOUNT_STATUSES),
    sortBy: enumOf(['registeredAt', 'userId', 'lotteryChances']),
    ...PAGED,
  },
  vehicles: {
    // the vehicle's status on the range's last day (Aktiv / Balans yoxdur / Silinən)
    status: enumOf(VEHICLE_STATUSES),
    platform: enumOf(PLATFORMS),
    vehicleId: idValidator,
    userId: idValidator,
    sortBy: enumOf(['addedAt', 'vehicleId', 'userId', 'status', 'platform']),
    ...PAGED,
  },
  subscriptions: {
    service: enumOf(SERVICES),
    // Aktiv / Balans yoxdur / deleted (Deaktiv or Silinən; Avtomobillər has none — the page ignores it there)
    status: enumOf(['ACTIVE', 'NO_BALANCE', 'DELETED']),
    sortBy: enumOf(['userId']),
    ...PAGED,
  },
  lifecycle: {
    // AUTO_REPORT = Avto hesabat (one-time reports, not a subscription — its own tab)
    service: enumOf(['PREMIUM', 'EXAM', 'VEHICLES', 'LICENSES', 'AUTO_REPORT']),
    asOf: (v) => isValidCalendarDate(v) && isWithin(v, demoHistoryFrom(DEMO_CONFIG), DEMO_CONFIG.referenceDate),
    tenureMode: enumOf(['firstActivation', 'currentContinuous', 'totalActive']),
    completedDurationMode: enumOf(['lastCompletedPeriod', 'firstPeriod', 'totalActive']),
  },
  events: {
    // Ümumi panel Aktivləşən / Deaktiv olan → their own event list (count = the card)
    eventGroup: enumOf(['activation', 'deactivation', 'creation']),
    service: enumOf(SERVICES),
    eventType: enumOf(SUBSCRIPTION_EVENT_TYPES),
    initiatedBy: enumOf(EVENT_INITIATORS),
    subscriptionId: idValidator,
    userId: idValidator,
    sortBy: enumOf(['occurredAt', 'subscriptionId', 'userId', 'service', 'status']),
    ...PAGED,
  },
  // Charge analitikası: no service = Hamısı
  chargeAnalytics: {
    service: enumOf(SERVICES),
  },
  charges: {
    service: enumOf(SERVICES),
    status: enumOf(CHARGE_STATUSES),
    method: enumOf(CHARGE_METHODS),
    subscriptionId: idValidator,
    transactionId: idValidator,
    userId: idValidator,
    sortBy: enumOf(['chargedAt', 'transactionId', 'subscriptionId', 'userId', 'service', 'status']),
    ...PAGED,
  },
}

/** Canonical parameter order in serialized URLs. */
const ORDER = [
  'dataset',
  'from',
  'to',
  'view',
  'service',
  'asOf',
  'tenureMode',
  'completedDurationMode',
  'status',
  'platform',
  'method',
  'eventType',
  'eventGroup',
  'initiatedBy',
  'vehicles',
  'licenses',
  'exam',
  'premium',
  'report',
  'lottery',
  'card',
  'regFrom',
  'regTo',
  'userId',
  'vehicleId',
  'subscriptionId',
  'transactionId',
  'sortBy',
  'sortOrder',
  'page',
  'pageSize',
]

export function parseFilters(page, params) {
  const allowed = PAGE_PARAMS[page]
  const dropped = []
  const rawDataset = params.get('dataset')
  const datasets = DATASET_IDS
  const dataset = isOneOf(datasets, rawDataset) ? rawDataset : datasets[0]
  if (rawDataset !== null && rawDataset !== dataset) dropped.push('dataset')
  const filters = { dataset }

  const from = params.get('from')
  const to = params.get('to')
  // Either bound may be empty (open range). "to" is the last included day: both present need from ≤ to, else both are dropped.
  const fromOk = from !== null && isValidCalendarDate(from)
  const toOk = to !== null && isValidCalendarDate(to)
  if (fromOk && toOk && from > to) {
    dropped.push('from', 'to')
  } else {
    if (fromOk) filters.from = from
    else if (from !== null) dropped.push('from')
    if (toOk) filters.to = to
    else if (to !== null) dropped.push('to')
  }

  const seen = new Set()
  for (const [key, value] of params) {
    if (key === 'dataset' || key === 'from' || key === 'to') continue
    if (seen.has(key)) {
      dropped.push(key)
      continue
    }
    seen.add(key)
    const validate = allowed[key]
    if (!validate || !validate(value)) {
      dropped.push(key)
      continue
    }
    const k = key
    if (k === 'page' || k === 'pageSize') filters[k] = Number(value)
    else if (k === 'sortOrder') filters.sortOrder = value
    else filters[k] = value
  }
  return { filters, dropped }
}

export function serializeFilters(filters) {
  const out = new URLSearchParams()
  for (const key of ORDER) {
    const v = filters[key]
    if (v === undefined || v === '') continue
    if (key === 'dataset' && DEFAULT_DATASETS.has(v)) continue
    if (key === 'page' && v === 1) continue
    if (key === 'pageSize' && v === DEFAULT_PAGE_SIZE) continue
    out.set(key, String(v))
  }
  return out
}

/** Keys whose change resets pagination (everything except page itself / pageSize resets too). */
export function withFilterPatch(current, patch) {
  const next = { ...current, ...patch }
  for (const k of Object.keys(patch)) if (patch[k] === undefined) delete next[k]
  const onlyPage = Object.keys(patch).every((k) => k === 'page')
  if (!onlyPage) delete next.page
  return next
}

export function pageIdFromPath(pathname) {
  const m = /^\/analytics\/([a-z]+)/.exec(pathname)
  return m && isOneOf(PAGE_IDS, m[1]) ? m[1] : null
}

export const DETAIL_PAGES = ['users', 'vehicles', 'subscriptions', 'events', 'charges']
