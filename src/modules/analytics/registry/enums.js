/**
 * Mock enum registry (spec §6). These are NOT confirmed backend statuses;
 * a backend adapter will map real values onto them later.
 */

/** SMSRadar has no "Naməlum" status (user, 08.12.2026). */
export const SUBSCRIPTION_STATUSES = ['ACTIVE', 'INACTIVE', 'NO_BALANCE', 'PENDING', 'CANCELLED']

/** A vehicle's status (user, 12.12.2026): Aktiv, Balans yoxdur (Gözləmədə too) or Silinən (deactivated = deleted). */
export const VEHICLE_STATUSES = ['ACTIVE', 'NO_BALANCE', 'DELETED']

/** Aktiv / Balans yoxdur (Gözləmədə too) / Silinən (Deaktiv = Ləğv: deleted) of a vehicle's subscription status. */
export const vehicleStatusOf = (status) => (status === 'ACTIVE' ? 'ACTIVE' : status === 'NO_BALANCE' || status === 'PENDING' ? 'NO_BALANCE' : 'DELETED')

export const SERVICES = ['VEHICLES', 'PREMIUM', 'EXAM', 'LICENSES']

/**
 * Per-user product status of İmtahan / Premium, as in the general admin's İstifadəçilər list
 * (Aktiv, Deaktiv, Balans yoxdur, Balans yoxlanılır, Aktiv + Gözləyir).
 */
export const USER_PRODUCT_STATUSES = ['ACTIVE', 'INACTIVE', 'NO_BALANCE', 'BALANCE_CHECKING', 'ACTIVE_PENDING']

/** Account status of a user (general admin: Aktiv / Silinib). */
export const USER_ACCOUNT_STATUSES = ['ACTIVE', 'DELETED']

/** Avto hesabat packages: a one-time report for 3 AZN or 6 AZN. */
export const AUTO_REPORT_PACKAGES = ['AZN_3', 'AZN_6']

/** Avto hesabat payment attempt: the money was taken (report given) or not. */
export const AUTO_REPORT_STATUSES = ['SUCCESS', 'FAILED']

/**
 * İstifadəçilər "Kart" filter, on the list's last day: ADDED = ever added a card (Ümumi),
 * ACTIVE = a card on now, DELETED = added one and removed it since (user, 12.12.2026).
 */
export const CARD_FILTERS = ['ADDED', 'ACTIVE', 'DELETED']

/**
 * İstifadəçilər "Avto hesabat" filter (by the list's last day): bought a 3 / 6 AZN report;
 * FAILED_ANY = at least one failed payment attempt (buyers included); FAILED_ONLY = tried, never
 * bought — the analytics card "Cəhd edib, ala bilməyənlər" (user, 13.12.2026).
 */
export const AUTO_REPORT_FILTERS = ['AZN_3', 'AZN_6', 'FAILED_ANY', 'FAILED_ONLY']

/**
 * Ümumi statistika service filter (status on the list's last day): Aktiv, Balans yoxdur, or
 * OPEN = Aktiv + Balans yoxdur (the Log's Hamısı column). No filter = Hamısı (everyone).
 * DEACTIVATED = had it, now only deleted ones (Deaktiv); NONE = never had it (Abunə yoxdur) —
 * user, 12.12.2026. Avtomobillər has no Deaktiv: a deleted vehicle is gone from the base.
 */
export const SERVICE_FILTERS = ['ACTIVE', 'NO_BALANCE', 'OPEN', 'DEACTIVATED', 'NONE']
export const VEHICLE_SERVICE_FILTERS = ['ACTIVE', 'NO_BALANCE', 'OPEN', 'NONE']

/**
 * Balans yoxdur = Balans yoxdur + Gözləmədə (waits for the money) on every page (user, 09.12.2026):
 * cards, lists, filters and the Log's Hamısı column count them together.
 */
export const NO_BALANCE_STATUSES = ['NO_BALANCE', 'PENDING']

/** Statuses an OPEN filter counts (Aktiv + Balans yoxdur). */
export const OPEN_STATUSES = ['ACTIVE', ...NO_BALANCE_STATUSES]

/** Does a subscription status match a filter value (ACTIVE / NO_BALANCE / OPEN / a raw status)? */
export const statusMatches = (status, wanted) =>
  wanted === 'OPEN'
    ? OPEN_STATUSES.includes(status)
    : wanted === 'NO_BALANCE'
      ? NO_BALANCE_STATUSES.includes(status)
      : wanted === 'DELETED'
        ? DELETED_SUBSCRIPTION_STATUSES.includes(status)
        : status === wanted

/**
 * A deleted subscription: Deaktiv and Ləğv edilib are one status for the business (Deaktiv = Ləğv).
 * Its name depends on the service (user, 14.12.2026): Avtomobillər / Vəsiqələr "Silinən" (the
 * subscription is deleted ~5 minutes after deactivation), Premium / İmtahan "Deaktiv".
 */
export const DELETED_SUBSCRIPTION_STATUSES = ['INACTIVE', 'CANCELLED']
export const SERVICES_DELETING_SUBSCRIPTIONS = ['VEHICLES', 'LICENSES']

/** İstifadəçilər "Loto şansları" filter: one type only — users with at least one chance. */
export const LOTTERY_FILTERS = ['WITH']

/** Rows of the Log sheet (the user's daily Excel: "Kateqoriyalar"), in sheet order. */
export const LOG_CATEGORIES = [
  'VEHICLES',
  'PREMIUM_USERS',
  'EXAM',
  'DRIVING_LICENSES',
  'CARD_CUSTOMERS',
  'AUTO_REPORT_AZN3',
  'AUTO_REPORT_AZN6',
  'CHANCE',
  'PREMIUM_EXAM_ACTIVE',
]

/** Sub-columns of every day in the Log sheet. */
export const LOG_COLUMNS = ['ACTIVE', 'ALL']

/** Mobile operator of the user's number (derived from the operator prefix). */
export const OPERATORS = ['AZERCELL', 'BAKCELL', 'NAR', 'NAXTEL', 'UNKNOWN']

export const PLATFORMS = ['ANDROID', 'IOS', 'WEB', 'SMS', 'OTHER']

/** Real sources (user, 10.12.2026): SMSRadar virtual balance, operator balance, card account. */
export const CHARGE_METHODS = ['VIRTUAL_BALANCE', 'MOBILE_BALANCE', 'BANK_CARD']

/** A charge took the money or not — no Gözləmədə / Naməlum in the real system. */
export const CHARGE_STATUSES = ['SUCCESS', 'FAILED']

export const ERROR_CODES = [
  'INSUFFICIENT_BALANCE',
  'CARD_EXPIRED',
  'PAYMENT_DECLINED',
  'OPERATOR_ERROR',
  'NETWORK_ERROR',
  'TIMEOUT',
  'SUBSCRIPTION_INACTIVE',
]

export const SUBSCRIPTION_EVENT_TYPES = [
  'SUBSCRIPTION_CREATED',
  'SUBSCRIPTION_ACTIVATED',
  'SUBSCRIPTION_REACTIVATED',
  'SUBSCRIPTION_DEACTIVATED',
  'SUBSCRIPTION_EXPIRED',
  'SUBSCRIPTION_CANCELLED',
]

export const GENERAL_EVENT_TYPES = ['USER_REGISTERED', 'VEHICLE_ADDED', 'CHARGE_ATTEMPTED']

export const EVENT_GROUPS = ['activation', 'deactivation', 'creation', 'all']

/** Who made a subscription event: SYSTEM = the balance ran out (Balans yoxdur). */
export const EVENT_INITIATORS = ['USER', 'ADMIN', 'SYSTEM']

export const DATA_SOURCES = ['BACKEND_SNAPSHOT', 'EVENT_AGGREGATION', 'EXCEL_IMPORT', 'MOCK']

/** DatasetType. `REAL` is reserved for the future backend integration. */
export const DATASET_TYPES = ['DEMO', 'IMPORTED']

/** URL/storage identifiers of datasets (`dataset=demo|imported`). */
export const DATASET_IDS = ['demo', 'imported']

export const DATA_AVAILABILITY = ['LOADING', 'SUCCESS', 'EMPTY', 'ERROR', 'UNAVAILABLE', 'PARTIAL']

export const ADDITION_TYPES = ['FIRST_ADDITION', 'RE_ADDITION']

export const IMPORT_STATUSES = ['SUCCESS', 'PARTIAL', 'FAILED']

export const PERMISSIONS = ['analytics.view', 'analytics.view_details', 'analytics.import', 'analytics.export']

export function isOneOf(values, value) {
  return typeof value === 'string' && values.includes(value)
}
