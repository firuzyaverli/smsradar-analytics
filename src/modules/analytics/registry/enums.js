/**
 * Mock enum registry (spec §6). These are NOT confirmed backend statuses;
 * a backend adapter will map real values onto them later.
 */

/** SMSRadar has no "Naməlum" status (user, 08.12.2026). */
export const SUBSCRIPTION_STATUSES = ['ACTIVE', 'INACTIVE', 'NO_BALANCE', 'PENDING', 'CANCELLED']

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

/** İstifadəçilər "Kart" filter: one type only — users who added a card up to the list's last day. */
export const CARD_FILTERS = ['ADDED']

/**
 * Ümumi statistika service filter (status on the list's last day): Aktiv, Balans yoxdur, or
 * OPEN = Aktiv + Balans yoxdur (the Log's Hamısı column). No filter = Hamısı (everyone).
 */
export const SERVICE_FILTERS = ['ACTIVE', 'NO_BALANCE', 'OPEN']

/** Statuses an OPEN filter counts. */
export const OPEN_STATUSES = ['ACTIVE', 'NO_BALANCE']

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

export const CHARGE_METHODS = ['BANK_CARD', 'MOBILE_BALANCE', 'OTHER']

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
