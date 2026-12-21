/** Central Azerbaijani UI labels (no i18n framework exists; spec §4). */
import { DELETED_SUBSCRIPTION_STATUSES, SERVICES_DELETING_SUBSCRIPTIONS, vehicleStatusOf } from './enums'

export const SERVICE_LABELS = {
  VEHICLES: 'Avtomobillər',
  PREMIUM: 'Premium',
  EXAM: 'İmtahan',
  LICENSES: 'Vəsiqələr',
}

export const SUBSCRIPTION_STATUS_LABELS = {
  ACTIVE: 'Aktiv',
  INACTIVE: 'Deaktiv',
  NO_BALANCE: 'Balans yoxdur',
  // Gözləmədə = Balans yoxdur on every page (one name everywhere — bug 13)
  PENDING: 'Balans yoxdur',
  CANCELLED: 'Ləğv edilib',
}

export const EVENT_TYPE_LABELS = {
  SUBSCRIPTION_CREATED: 'Yaradıldı',
  SUBSCRIPTION_ACTIVATED: 'Aktivləşdi',
  SUBSCRIPTION_REACTIVATED: 'Yenidən aktivləşdi',
  SUBSCRIPTION_DEACTIVATED: 'Deaktiv edildi',
  SUBSCRIPTION_EXPIRED: 'Balans bitdi',
  SUBSCRIPTION_CANCELLED: 'Ləğv edildi',
}

/** Event list groups: the Ümumi panel Aktivləşən / Deaktiv olan cards open these. */
export const EVENT_GROUP_LABELS = { activation: 'Aktivləşən', deactivation: 'Deaktiv olan', creation: 'Yaradılan' }

export const EVENT_INITIATOR_LABELS = { USER: 'İstifadəçi', ADMIN: 'Admin', SYSTEM: 'Sistem' }

export const VEHICLE_STATUS_LABELS = { ACTIVE: 'Aktiv', NO_BALANCE: 'Balans yoxdur', DELETED: 'Silinən' }

/** Name of a deleted (Deaktiv / Ləğv edilib) subscription of a service: Silinən or Deaktiv (user, 14.12.2026). */
export const deletedLabelOf = (service) => (SERVICES_DELETING_SUBSCRIPTIONS.includes(service) ? 'Silinən' : 'Deaktiv')

/** A subscription status as every page shows it for a service: Deaktiv / Ləğv edilib → deletedLabelOf; a vehicle's Gözləmədə → Balans yoxdur. */
export function serviceStatusLabel(service, status) {
  if (DELETED_SUBSCRIPTION_STATUSES.includes(status)) return deletedLabelOf(service)
  if (service === 'VEHICLES') return VEHICLE_STATUS_LABELS[vehicleStatusOf(status)]
  return SUBSCRIPTION_STATUS_LABELS[status]
}

export const USER_PRODUCT_STATUS_LABELS = {
  ACTIVE: 'Aktiv',
  INACTIVE: 'Deaktiv',
  NO_BALANCE: 'Balans yoxdur',
  BALANCE_CHECKING: 'Balans yoxlanılır',
  ACTIVE_PENDING: 'Aktiv + Gözləyir',
}

export const USER_ACCOUNT_STATUS_LABELS = {
  ACTIVE: 'Aktiv',
  DELETED: 'Silinib',
}

export const CARD_FILTER_LABELS = {
  ADDED: 'Kart əlavə edənlər (Ümumi)',
  ACTIVE: 'Aktiv kart',
  DELETED: 'Kartı silinmiş',
}

export const SERVICE_FILTER_LABELS = {
  ACTIVE: 'Aktiv',
  NO_BALANCE: 'Balans yoxdur',
  OPEN: 'Aktiv + Balans yoxdur',
  DEACTIVATED: 'Deaktiv',
}

export const LOTTERY_FILTER_LABELS = {
  WITH: 'Loto şansı',
}

export const AUTO_REPORT_PACKAGE_LABELS = {
  AZN_3: '3 AZN',
  AZN_6: '6 AZN',
}

export const AUTO_REPORT_FILTER_LABELS = {
  ...AUTO_REPORT_PACKAGE_LABELS,
  FAILED_ANY: 'Ən azı bir uğursuz cəhd',
  FAILED_ONLY: 'Cəhd edib, ala bilməyənlər',
}

export const AUTO_REPORT_STATUS_LABELS = {
  SUCCESS: 'Uğurlu',
  FAILED: 'Uğursuz',
}

export const LOG_CATEGORY_LABELS = {
  VEHICLES: 'Avtomobillər',
  PREMIUM_USERS: 'Premium istifadəçiləri',
  EXAM: 'İmtahan istifadəçiləri',
  DRIVING_LICENSES: 'Vəsiqələr',
  CARD_CUSTOMERS: 'Kart müştəriləri',
  AUTO_REPORT_AZN3: 'Avto hesabat — 3 AZN',
  AUTO_REPORT_AZN6: 'Avto hesabat — 6 AZN',
  CHANCE: 'Loto şansları',
  PREMIUM_EXAM_ACTIVE: 'Premium + İmtahan aktiv',
}

export const LOG_COLUMN_LABELS = {
  ACTIVE: 'Aktiv',
  ALL: 'Hamısı',
}

export const OPERATOR_LABELS = {
  AZERCELL: 'Azercell',
  BAKCELL: 'Bakcell',
  NAR: 'Nar',
  NAXTEL: 'Naxtel',
  UNKNOWN: 'Naməlum',
}

export const PLATFORM_LABELS = {
  ANDROID: 'Android',
  IOS: 'iOS',
  WEB: 'Web',
  SMS: 'SMS',
  OTHER: 'Digər',
}

export const CHARGE_METHOD_LABELS = {
  VIRTUAL_BALANCE: 'SMSRadar virtual balans',
  MOBILE_BALANCE: 'Operator balansı',
  BANK_CARD: 'Kart hesabı',
}

/** Charge analitikası method cards: the number is users, not payments. */
export const CHARGE_METHOD_PAYER_LABELS = {
  VIRTUAL_BALANCE: 'SMSRadar virtual balansı ilə ödəyən istifadəçilər',
  MOBILE_BALANCE: 'Operator balansı ilə ödəyən istifadəçilər',
  BANK_CARD: 'Kartla ödəyən istifadəçilər',
}

/** Charge analitikası users tree: whole names, so a proper name (SMSRadar) is never lower-cased. */
export const CHARGE_METHOD_ONLY_LABELS = {
  VIRTUAL_BALANCE: 'Yalnız SMSRadar virtual balans',
  MOBILE_BALANCE: 'Yalnız operator balansı',
  BANK_CARD: 'Yalnız kart hesabı',
}

export const CHARGE_STATUS_LABELS = {
  SUCCESS: 'Uğurlu',
  FAILED: 'Uğursuz',
}

export const ERROR_CODE_LABELS = {
  INSUFFICIENT_BALANCE: 'Balans kifayət deyil',
  CARD_EXPIRED: 'Kartın müddəti bitib',
  PAYMENT_DECLINED: 'Ödəniş rədd edildi',
  OPERATOR_ERROR: 'Operator xətası',
  NETWORK_ERROR: 'Şəbəkə xətası',
  TIMEOUT: 'Vaxt limiti aşıldı',
  SUBSCRIPTION_INACTIVE: 'Abunəlik aktiv deyil',
}

export const ADDITION_TYPE_LABELS = {
  FIRST_ADDITION: 'İlk əlavə',
  RE_ADDITION: 'Təkrar əlavə',
}

export const DATASET_LABELS = {
  demo: 'Demo məlumatlar',
  imported: 'Excel məlumatları',
}

export const MESSAGES = {
  noDataInRange: 'Bu tarix intervalı üzrə məlumat mövcud deyil',
  metricUnavailableForDataset: 'Bu göstərici seçilmiş dataset üzrə mövcud deyil',
  partialRange: 'Seçilmiş tarix intervalının bəzi günləri üzrə məlumat mövcud deyil.',
  detailUnavailableForDataset: 'Bu dataset üzrə detallı əməliyyat məlumatları mövcud deyil',
  detailUnavailableForDate:
    'Bu tarix üzrə ümumi statistika mövcuddur, lakin detallı əməliyyat məlumatları əlçatan deyil.',
  reconciliationMismatch: 'Aqreqat və detallı məlumat arasında uyğunsuzluq mövcuddur.',
  importedEmpty: 'Hələ Excel məlumatları import edilməyib',
  accessDenied: 'Bu bölməyə giriş icazəniz yoxdur.',
  notFound: 'Səhifə tapılmadı.',
  pageError: 'Səhifə açıla bilmədi.',
  pageErrorHint: 'Yenidən cəhd edin və ya menyudan başqa bölmə seçin.',
  genericError: 'Məlumatları yükləmək mümkün olmadı.',
  uniqueNeedsDetail: 'İnterval üzrə unikal say üçün detallı məlumat tələb olunur.',
  noValue: '—',
}

export const PRESET_TOOLTIPS = {
  last7: 'Bu gün daxil olmaqla son 7 gün',
  datasetLast7: 'İmport edilmiş məlumatların son günü daxil olmaqla son 7 gün',
}
