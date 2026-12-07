/** Central Azerbaijani UI labels (no i18n framework exists; spec §4). */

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
  PENDING: 'Gözləmədə',
  CANCELLED: 'Ləğv edilib',
  UNKNOWN: 'Naməlum',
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
  ADDED: 'Kart əlavə edənlər',
}

export const SERVICE_FILTER_LABELS = {
  ACTIVE: 'Aktiv',
  NO_BALANCE: 'Balans yoxdur',
  OPEN: 'Aktiv + Balans yoxdur',
}

export const LOTTERY_FILTER_LABELS = {
  WITH: 'Loto şansı',
}

export const ACCIDENT_HISTORY_PLAN_LABELS = {
  AZN_3: '3 AZN',
  AZN_6: '6 AZN',
}

export const LOG_CATEGORY_LABELS = {
  VEHICLES: 'Avtomobillərin sayı',
  PREMIUM_USERS: 'Premium userlərin sayı',
  EXAM: 'İmtahan sayı',
  DRIVING_LICENSES: 'Sürücülük vəsiqəsinin sayı',
  CARD_CUSTOMERS: 'Kart müştərilərinin sayı',
  ACCIDENT_HISTORY_AZN3: 'Qəza tarixçəsi — 3 AZN',
  ACCIDENT_HISTORY_AZN6: 'Qəza tarixçəsi — 6 AZN',
  CHANCE: 'Shans sayı',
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
  UNKNOWN: 'Naməlum',
}

export const CHARGE_METHOD_LABELS = {
  BANK_CARD: 'Bank kartı',
  MOBILE_BALANCE: 'Mobil balans',
  OTHER: 'Digər',
  UNKNOWN: 'Naməlum',
}

export const CHARGE_STATUS_LABELS = {
  SUCCESS: 'Uğurlu',
  FAILED: 'Uğursuz',
  PENDING: 'Gözləmədə',
  UNKNOWN: 'Naməlum',
}

export const ERROR_CODE_LABELS = {
  INSUFFICIENT_BALANCE: 'Balans kifayət deyil',
  CARD_EXPIRED: 'Kartın müddəti bitib',
  PAYMENT_DECLINED: 'Ödəniş rədd edildi',
  OPERATOR_ERROR: 'Operator xətası',
  NETWORK_ERROR: 'Şəbəkə xətası',
  TIMEOUT: 'Vaxt limiti aşıldı',
  SUBSCRIPTION_INACTIVE: 'Abunəlik aktiv deyil',
  UNKNOWN_ERROR: 'Naməlum xəta',
}

export const ADDITION_TYPE_LABELS = {
  FIRST_ADDITION: 'İlk əlavə',
  RE_ADDITION: 'Təkrar əlavə',
  UNKNOWN: 'Naməlum',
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
  genericError: 'Məlumatları yükləmək mümkün olmadı.',
  uniqueNeedsDetail: 'İnterval üzrə unikal say üçün detallı məlumat tələb olunur.',
  noValue: '—',
}

export const PRESET_TOOLTIPS = {
  last7: 'Cari tarixdən başlayaraq son 7 təqvim günü.',
  datasetLast7: 'Import edilmiş məlumatların son mövcud tarixindən başlayaraq son 7 təqvim günü.',
}
