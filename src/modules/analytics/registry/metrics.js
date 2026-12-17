/**
 * Metric registry / data dictionary (documented in docs/analytics/PROJECT_STATE.md §11).
 * Mock definitions — every business meaning still needs backend confirmation.
 */

export const METRIC_GROUPS = ['subscriptions', 'customers', 'autoReports', 'users', 'vehicles', 'subscriptionEvents', 'charges']

const BOTH = ['demo', 'imported']
const DEMO_ONLY = ['demo']

const SUBSCRIPTION_SERVICES = [
  { service: 'VEHICLES', prefix: 'vehicles', label: 'Avtomobillər', excelLabels: ['Avtomobillərin sayı', 'Avtomobillər'] },
  { service: 'PREMIUM', prefix: 'premium', label: 'Premium', excelLabels: ['Premium userlərin sayı', 'Premium istifadəçiləri'] },
  { service: 'EXAM', prefix: 'exam', label: 'İmtahan', excelLabels: ['İmtahan sayı', 'İmtahan istifadəçiləri'] },
  {
    service: 'LICENSES',
    prefix: 'licenses',
    label: 'Vəsiqələr',
    excelLabels: ['Sürücülük vəsiqəsinin sayı', 'Vəsiqələr'],
  },
]

const subscriptionSnapshots = SUBSCRIPTION_SERVICES.flatMap(({ service, prefix, label, excelLabels }) => [
  {
    key: `${prefix}_active`,
    label: `${label} — aktiv abunəliklər`,
    group: 'subscriptions',
    type: 'SNAPSHOT',
    unit: 'SUBSCRIPTION',
    service,
    availableIn: BOTH,
    excel: { labels: excelLabels, column: 'active' },
    description: 'Günün sonuna ACTIVE statusunda olan abunəliklər.',
  },
  {
    key: `${prefix}_inactive`,
    label: service === 'VEHICLES' || service === 'LICENSES' ? `${label} — silinən` : `${label} — deaktiv abunəliklər`,
    group: 'subscriptions',
    type: 'SNAPSHOT',
    unit: 'SUBSCRIPTION',
    service,
    // Excel has no "Deaktiv" column; total − active is NOT a valid derivation (other statuses exist).
    availableIn: DEMO_ONLY,
    description:
      service === 'VEHICLES'
        ? 'Günün sonunadək silinmiş (deaktiv edilmiş) avtomobillər — deaktiv edilən avtomobil sistemdən silinir. Bazada deyil, Ümumi-yə daxil deyil.'
        : service === 'LICENSES'
          ? 'Günün sonunadək silinmiş vəsiqə abunəlikləri: deaktiv edilən abunəlik 5 dəqiqə sonra avtomatik silinir (Deaktiv + Ləğv edilib). Ümumi-yə daxildir.'
          : 'Günün sonuna Deaktiv və ya Ləğv edilib (silinmiş) statusunda olan abunəliklər.',
  },
  {
    key: `${prefix}_no_balance`,
    label: `${label} — balans yoxdur`,
    group: 'subscriptions',
    type: 'SNAPSHOT',
    unit: 'SUBSCRIPTION',
    service,
    // Excel has no such column (total − active would need the backend's confirmation).
    availableIn: DEMO_ONLY,
    description: 'Günün sonuna Balans yoxdur və ya Gözləmədə (ödəniş alınmayıb) statusunda olan abunəliklər.',
  },
  {
    key: `${prefix}_total`,
    label: `${label} — ümumi abunəliklər`,
    group: 'subscriptions',
    type: 'SNAPSHOT',
    unit: 'SUBSCRIPTION',
    service,
    availableIn: BOTH,
    excel: { labels: excelLabels, column: 'total' },
    // Avtomobillər: a deactivated vehicle is deleted from the DB → Ümumi = Aktiv + Balans yoxdur.
    description:
      service === 'VEHICLES'
        ? 'Günün sonuna bazada olan (silinməmiş) avtomobillər: Aktiv + Balans yoxdur (Gözləmədə daxil).'
        : 'Günün sonuna bütün statuslarda abunəliklər: Aktiv + Balans yoxdur (Gözləmədə daxil) + Deaktiv.',
  },
])

export const METRICS = [
  ...subscriptionSnapshots,
  {
    key: 'card_customers_total',
    label: 'Kart müştəriləri',
    group: 'customers',
    type: 'SNAPSHOT',
    unit: 'USER',
    availableIn: BOTH,
    excel: { labels: ['Kart müştərilərinin sayı', 'Kart müştəriləri'], column: 'total' },
    description: 'Günün sonuna qədər kart əlavə etmiş distinct istifadəçilər (sonradan silsələr də).',
  },
  {
    key: 'card_customers_active',
    label: 'Aktiv kart',
    group: 'customers',
    type: 'SNAPSHOT',
    unit: 'USER',
    availableIn: DEMO_ONLY,
    description: 'Günün sonuna kartı əlavə edilmiş vəziyyətdə olan istifadəçilər.',
  },
  {
    key: 'card_customers_deleted',
    label: 'Kartı silinmiş',
    group: 'customers',
    type: 'SNAPSHOT',
    unit: 'USER',
    availableIn: DEMO_ONLY,
    description: 'Kart əlavə etmiş, amma günün sonuna kartı silinmiş istifadəçilər (Ümumi − Aktiv).',
  },
  // Avto hesabat: one-time paid car-history reports, not a subscription.
  {
    key: 'auto_report_azn3',
    label: 'Avto hesabat — 3 AZN',
    group: 'autoReports',
    type: 'SNAPSHOT',
    unit: 'REPORT',
    availableIn: DEMO_ONLY,
    description: 'Günün sonunadək satılmış (ödənişi uğurlu) 3 AZN-lik hesabatlar — kumulyativ.',
  },
  {
    key: 'auto_report_azn6',
    label: 'Avto hesabat — 6 AZN',
    group: 'autoReports',
    type: 'SNAPSHOT',
    unit: 'REPORT',
    availableIn: DEMO_ONLY,
    description: 'Günün sonunadək satılmış (ödənişi uğurlu) 6 AZN-lik hesabatlar — kumulyativ.',
  },
  {
    key: 'auto_report_total',
    label: 'Avto hesabat — cəmi (3 + 6 AZN)',
    group: 'autoReports',
    type: 'SNAPSHOT',
    unit: 'REPORT',
    availableIn: BOTH,
    excel: { labels: ['Avto hesabat sayı'], column: 'total' },
    description: 'Günün sonunadək satılmış hesabatların cəmi (3 AZN + 6 AZN).',
  },
  {
    key: 'auto_report_attempts',
    label: 'Avto hesabat — ödəniş cəhdləri',
    group: 'autoReports',
    type: 'FLOW',
    unit: 'TRANSACTION',
    availableIn: DEMO_ONLY,
    description: 'Gün ərzində hesabat üçün bütün ödəniş cəhdləri (uğurlu + uğursuz).',
  },
  {
    key: 'auto_report_successful',
    label: 'Avto hesabat — uğurlu ödənişlər',
    group: 'autoReports',
    type: 'FLOW',
    unit: 'TRANSACTION',
    availableIn: DEMO_ONLY,
    description: 'Gün ərzində pulu çıxan və hesabatı verilən cəhdlər (satılan hesabatlar).',
  },
  {
    key: 'auto_report_failed',
    label: 'Avto hesabat — uğursuz ödənişlər',
    group: 'autoReports',
    type: 'FLOW',
    unit: 'TRANSACTION',
    availableIn: DEMO_ONLY,
    description: 'Gün ərzində pulu çıxmayan cəhdlər (balans yoxdur, kart rədd edib və s.).',
  },
  // The same attempts per package (3 AZN + 6 AZN = the status total above).
  ...[
    ['successful', 'uğurlu', 'azn3', '3 AZN'],
    ['successful', 'uğurlu', 'azn6', '6 AZN'],
    ['failed', 'uğursuz', 'azn3', '3 AZN'],
    ['failed', 'uğursuz', 'azn6', '6 AZN'],
  ].map(([status, statusLabel, pkg, pkgLabel]) => ({
    key: `auto_report_${status}_${pkg}`,
    label: `Avto hesabat — ${statusLabel} ödənişlər (${pkgLabel})`,
    group: 'autoReports',
    type: 'FLOW',
    unit: 'TRANSACTION',
    availableIn: DEMO_ONLY,
    description: `Gün ərzində ${pkgLabel}-lik hesabat üçün ${statusLabel} ödəniş cəhdləri.`,
  })),
  {
    key: 'lottery_chances_total',
    label: 'Loto şansları',
    group: 'customers',
    type: 'SNAPSHOT',
    unit: 'CHANCE',
    availableIn: BOTH,
    excel: { labels: ['Şans sayı', 'Shans sayi', 'Loto şansları'], column: 'total' },
    description: 'Gün sonuna mövcud şanslar.',
  },
  {
    key: 'lottery_users_total',
    label: 'Şansı olan istifadəçilər',
    group: 'customers',
    type: 'SNAPSHOT',
    unit: 'USER',
    availableIn: DEMO_ONLY,
    description: 'Gün sonuna ən azı bir loto şansı olan istifadəçilər (Ümumi statistika "Loto şansları" siyahısı).',
  },
  {
    key: 'premium_exam_active_users',
    label: 'Premium + İmtahan aktiv',
    group: 'customers',
    type: 'SNAPSHOT',
    unit: 'USER',
    availableIn: BOTH,
    // Approved (Phase 0 Q2): value is in the "Hamısı" column of the Excel file.
    excel: { labels: ['Premium + İmtahan aktiv'], column: 'total' },
    description: 'Premium və İmtahan abunəliyi eyni anda aktiv olan distinct istifadəçilər (iki sayın cəmi deyil).',
  },
  {
    key: 'users_total',
    label: 'Ümumi istifadəçilər',
    group: 'users',
    type: 'SNAPSHOT',
    unit: 'USER',
    availableIn: DEMO_ONLY,
    description: 'Günün sonuna qeydiyyatda olan bütün istifadəçilər (İstifadəçilər siyahısı ilə eyni).',
  },
  {
    key: 'users_active',
    label: 'Aktiv istifadəçilər',
    group: 'users',
    type: 'SNAPSHOT',
    unit: 'USER',
    availableIn: DEMO_ONLY,
    description: 'Günün sonuna hesabı aktiv olan istifadəçilər (Ümumi istifadəçilər − silinənlər).',
  },
  {
    key: 'users_inactive',
    label: 'Silinmiş istifadəçilər',
    group: 'users',
    type: 'SNAPSHOT',
    unit: 'USER',
    availableIn: DEMO_ONLY,
    description: 'Günün sonuna hesabı silinmiş (Silinib) istifadəçilər.',
  },
  {
    key: 'new_users',
    label: 'Yeni istifadəçilər',
    group: 'users',
    type: 'FLOW',
    unit: 'USER',
    availableIn: DEMO_ONLY,
    description: 'İlk uğurlu qeydiyyat.',
  },
  {
    key: 'vehicle_additions',
    label: 'Yeni avtomobil əlavələri',
    group: 'vehicles',
    type: 'FLOW',
    unit: 'EVENT',
    availableIn: DEMO_ONLY,
    description: 'SMSRadar qarajına uğurlu əlavə (dövlət qeydiyyatı deyil).',
  },
  {
    key: 'unique_vehicle_users',
    label: 'Avtomobil əlavə edən unikal istifadəçilər',
    group: 'vehicles',
    type: 'UNIQUE_FLOW',
    unit: 'USER',
    availableIn: DEMO_ONLY,
    description: 'İnterval üzrə distinct User ID.',
  },
  {
    key: 'unique_vehicles_added',
    label: 'Unikal avtomobillər',
    group: 'vehicles',
    type: 'UNIQUE_FLOW',
    unit: 'VEHICLE',
    availableIn: DEMO_ONLY,
    description: 'İnterval üzrə distinct Vehicle ID (DQN deyil).',
  },
  {
    key: 'new_subscriptions',
    label: 'Yeni abunəliklər',
    group: 'subscriptionEvents',
    type: 'FLOW',
    unit: 'SUBSCRIPTION',
    availableIn: DEMO_ONLY,
    description: 'Yeni Subscription ID üzrə yaradılma.',
  },
  {
    key: 'activated_subscriptions',
    label: 'Aktivləşən abunəliklər',
    group: 'subscriptionEvents',
    type: 'FLOW',
    unit: 'EVENT',
    availableIn: DEMO_ONLY,
    description: 'Qeyri-ACTIVE → ACTIVE keçidləri (ilk aktivləşmə və reaktivasiya).',
  },
  {
    key: 'deactivated_subscriptions',
    label: 'Deaktiv olan abunəliklər',
    group: 'subscriptionEvents',
    type: 'FLOW',
    unit: 'EVENT',
    availableIn: DEMO_ONLY,
    description: 'ACTIVE → qeyri-ACTIVE keçidləri.',
  },
  {
    key: 'reactivated_subscriptions',
    label: 'Yenidən aktivləşən abunəliklər',
    group: 'subscriptionEvents',
    type: 'FLOW',
    unit: 'EVENT',
    availableIn: DEMO_ONLY,
    description: 'Əvvəllər aktiv olmuş abunəliyin təkrar aktivləşməsi.',
  },
  {
    key: 'charge_attempts',
    label: 'Charge cəhdləri',
    group: 'charges',
    type: 'FLOW',
    unit: 'TRANSACTION',
    availableIn: DEMO_ONLY,
    description: 'Transaction ID üzrə dedupe edilmiş cəhdlər.',
  },
  {
    key: 'successful_charges',
    label: 'Uğurlu charge-lar',
    group: 'charges',
    type: 'FLOW',
    unit: 'TRANSACTION',
    availableIn: DEMO_ONLY,
    description: 'SUCCESS statuslu cəhdlər.',
  },
  {
    key: 'failed_charges',
    label: 'Uğursuz charge-lar',
    group: 'charges',
    type: 'FLOW',
    unit: 'TRANSACTION',
    availableIn: DEMO_ONLY,
    description: 'FAILED statuslu cəhdlər.',
  },
  {
    key: 'unique_charged_subscriptions',
    label: 'Uğurla charge olunan unikal abunəliklər',
    group: 'charges',
    type: 'UNIQUE_FLOW',
    unit: 'SUBSCRIPTION',
    availableIn: DEMO_ONLY,
    description: 'Yalnız SUCCESS cəhdlər üzrə distinct Subscription ID.',
  },
]

const BY_KEY = new Map(METRICS.map((m) => [m.key, m]))

export function getMetric(key) {
  return BY_KEY.get(key)
}

export function isMetricAvailable(key, dataset) {
  return BY_KEY.get(key)?.availableIn.includes(dataset) ?? false
}

/**
 * Normalizes an Excel row label for registry matching (spec §11):
 * trims, collapses whitespace, normalizes spacing around "+", Azerbaijani-aware lowercasing,
 * and folds dotted/dotless i (İ/I/ı/i) so "İmtahan sayı" and "Imtahan sayi" match.
 * Other spelling variants (e.g. "Shans" vs "Şans") are explicit aliases, not fuzzy matches.
 */
export function normalizeMetricLabel(raw) {
  return raw
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*\+\s*/g, ' + ')
    .toLocaleLowerCase('az')
    .replace(/̇/g, '')
    .replace(/ı/g, 'i')
}

/** Finds the metric for an Excel row label + column. Returns undefined for unknown labels/columns. */
export function findMetricByExcelLabel(label, column) {
  const normalized = normalizeMetricLabel(label)
  return METRICS.find(
    (m) => m.excel?.column === column && m.excel.labels.some((l) => normalizeMetricLabel(l) === normalized),
  )
}
