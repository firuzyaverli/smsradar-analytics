import { AUTO_REPORT_PACKAGES, AUTO_REPORT_STATUSES, SERVICES } from './enums'
import { AUTO_REPORT_PACKAGE_LABELS, AUTO_REPORT_STATUS_LABELS, SERVICE_LABELS } from './labels'

/**
 * Avto hesabat metric registry. A report is a ONE-TIME paid check of
 * a car's history (3 AZN or 6 AZN) — not a subscription: no Aktiv / Deaktiv, no periods, no
 * returns. What is counted is the payment attempt: Uğurlu (money taken, report given = a sold
 * report) or Uğursuz. A user can check any number of cars.
 *
 * Every card and chart category is defined once here; the counts and the drill-down lists use the
 * SAME predicates, so a number always equals the length of the list it opens.
 */

/** Tab id on the Abunəlik analitikası page (beside the subscription services). */
export const AUTO_REPORT_SERVICE = 'AUTO_REPORT'
export const AUTO_REPORT_TITLE = 'Avto hesabat'

/** Charge analitikası: everything users pay for — the subscription services + Avto hesabat (user, 21.12.2026). */
export const PAID_SERVICES = [...SERVICES, AUTO_REPORT_SERVICE]
export const PAID_SERVICE_LABELS = { ...SERVICE_LABELS, [AUTO_REPORT_SERVICE]: AUTO_REPORT_TITLE }
export const ALL_PAID_SERVICES_LABEL = 'Bütün abunəliklər və Avto hesabat'

/** Month / day columns: one stacked column per status, its packages stacked inside. */
export const AUTO_REPORT_GROUPS = AUTO_REPORT_STATUSES
export const AUTO_REPORT_GROUP_LABELS = AUTO_REPORT_STATUS_LABELS

/** Chart categories = status × package ("SUCCESS_AZN_3" …). */
export const AUTO_REPORT_CATEGORIES = AUTO_REPORT_STATUSES.flatMap((status) =>
  AUTO_REPORT_PACKAGES.map((pkg) => ({ id: `${status}_${pkg}`, group: status, status, package: pkg, label: AUTO_REPORT_PACKAGE_LABELS[pkg] })),
)

/** Every attempt of the period. */
export const ALL_ATTEMPTS = 'ALL'
export const ALL_ATTEMPTS_LABEL = 'Cəmi cəhd'

/**
 * Does an attempt belong to a chart category? A category (status × package), a group (status =
 * all its packages) or ALL.
 */
export function attemptInCategory(r, categoryId) {
  if (categoryId === ALL_ATTEMPTS) return true
  if (AUTO_REPORT_STATUSES.includes(categoryId)) return r.status === categoryId
  return `${r.status}_${r.package}` === categoryId
}

/** Label of a chart category / group / ALL ("Uğurlu: 3 AZN", "Uğursuz", "Cəmi cəhd"). */
export function autoReportCategoryLabel(categoryId) {
  if (categoryId === ALL_ATTEMPTS) return ALL_ATTEMPTS_LABEL
  if (AUTO_REPORT_STATUSES.includes(categoryId)) return AUTO_REPORT_GROUP_LABELS[categoryId]
  const c = AUTO_REPORT_CATEGORIES.find((x) => x.id === categoryId)
  return c ? `${AUTO_REPORT_GROUP_LABELS[c.group]}: ${c.label}` : categoryId
}

/* ---------- Cards ---------- */

const sold = (r) => r.status === 'SUCCESS'

/**
 * Cards up to the as-of date. ATTEMPT cards count payment attempts; USER cards count users
 * (one row per user who has made at least one attempt).
 */
export const AUTO_REPORT_CARDS = [
  {
    id: 'total',
    kind: 'ATTEMPT',
    label: 'Ümumi ödəniş cəhdləri',
    description: 'Vəziyyət tarixinədək hesabat üçün edilən bütün ödəniş cəhdləri (uğurlu + uğursuz).',
    predicate: () => true,
  },
  { id: 'success', kind: 'ATTEMPT', label: 'Uğurlu', description: 'Pulu çıxıb, hesabat verilib (satılan hesabatlar).', predicate: sold },
  { id: 'failed', kind: 'ATTEMPT', label: 'Uğursuz', description: 'Pulu çıxmayıb (balans yoxdur, kart rədd edib və s.).', predicate: (r) => r.status === 'FAILED' },
  { id: 'successAzn3', kind: 'ATTEMPT', label: '3 AZN', description: 'Satılan 3 AZN-lik hesabatlar.', predicate: (r) => sold(r) && r.package === 'AZN_3' },
  { id: 'successAzn6', kind: 'ATTEMPT', label: '6 AZN', description: 'Satılan 6 AZN-lik hesabatlar.', predicate: (r) => sold(r) && r.package === 'AZN_6' },
  {
    id: 'users',
    kind: 'USER',
    label: 'Ümumi istifadəçilər',
    description: 'Vəziyyət tarixinədək qeydiyyatdan keçən bütün istifadəçilər (Ümumi paneldəki say).',
    predicate: () => true,
  },
  {
    id: 'neverTried',
    kind: 'USER',
    label: 'Heç vaxt hesabat almağa cəhd etməyib',
    description: 'Bir dəfə də olsun hesabat üçün ödəniş cəhdi etməyib.',
    predicate: (u) => u.attempts === 0,
  },
  {
    id: 'tried',
    kind: 'USER',
    label: 'Hesabat almağa cəhd edənlər',
    description: 'Ən azı bir ödəniş cəhdi edib (uğurlu və ya uğursuz).',
    predicate: (u) => u.attempts > 0,
  },
  {
    id: 'buyers',
    kind: 'USER',
    label: 'Hesabat alan istifadəçilər',
    description: 'Ən azı bir hesabatı uğurla alan istifadəçilər.',
    predicate: (u) => u.sold > 0,
  },
  {
    id: 'repeatBuyers',
    kind: 'USER',
    label: 'Bir neçə hesabat alanlar',
    description: 'Ən azı iki hesabat alanlar (bir neçə maşını və ya eyni maşını təkrar yoxlayıblar).',
    predicate: (u) => u.sold > 1,
  },
  {
    id: 'failedOnly',
    kind: 'USER',
    label: 'Cəhd edib, ala bilməyənlər',
    description: 'Ödəniş cəhdi edib, heç bir cəhdi uğurlu olmayan istifadəçilər.',
    predicate: (u) => u.attempts > 0 && u.sold === 0,
  },
  // Hesabat alanlar by package (user, 10.12.2026): only 3 AZN + only 6 AZN + both = buyers
  {
    id: 'buyersAzn3Only',
    kind: 'USER',
    group: 'Hesabat alanlar',
    label: 'Yalnız 3 AZN',
    description: 'Yalnız 3 AZN-lik hesabat alıblar.',
    predicate: (u) => u.soldAzn3 > 0 && u.soldAzn6 === 0,
  },
  {
    id: 'buyersAzn6Only',
    kind: 'USER',
    group: 'Hesabat alanlar',
    label: 'Yalnız 6 AZN',
    description: 'Yalnız 6 AZN-lik hesabat alıblar.',
    predicate: (u) => u.soldAzn6 > 0 && u.soldAzn3 === 0,
  },
  {
    id: 'buyersBoth',
    kind: 'USER',
    group: 'Hesabat alanlar',
    label: 'Hər iki paket',
    description: 'Həm 3 AZN-lik, həm 6 AZN-lik hesabat alıblar.',
    predicate: (u) => u.soldAzn3 > 0 && u.soldAzn6 > 0,
  },
  // Ala bilməyənlər by the package they tried (user, 10.12.2026): only 3 + only 6 + both = failedOnly
  {
    id: 'failedAzn3Only',
    kind: 'USER',
    group: 'Ala bilməyənlər',
    label: 'Yalnız 3 AZN',
    description: 'Yalnız 3 AZN-lik hesabata cəhd edib, ala bilməyib.',
    predicate: (u) => u.attempts > 0 && u.sold === 0 && u.failedAzn3 > 0 && u.failedAzn6 === 0,
  },
  {
    id: 'failedAzn6Only',
    kind: 'USER',
    group: 'Ala bilməyənlər',
    label: 'Yalnız 6 AZN',
    description: 'Yalnız 6 AZN-lik hesabata cəhd edib, ala bilməyib.',
    predicate: (u) => u.attempts > 0 && u.sold === 0 && u.failedAzn6 > 0 && u.failedAzn3 === 0,
  },
  {
    id: 'failedBoth',
    kind: 'USER',
    group: 'Ala bilməyənlər',
    label: 'Hər iki paket',
    description: 'Həm 3 AZN-lik, həm 6 AZN-lik hesabata cəhd edib, heç birini ala bilməyib.',
    predicate: (u) => u.attempts > 0 && u.sold === 0 && u.failedAzn3 > 0 && u.failedAzn6 > 0,
  },
]

export const autoReportCardById = (id) => AUTO_REPORT_CARDS.find((c) => c.id === id)

/** User cards shown in the card grid (the attempt cards are in the summary card). */
export const AUTO_REPORT_USER_CARDS = AUTO_REPORT_CARDS.filter((c) => c.kind === 'USER')

/* ---------- Charts ---------- */

/** Month-by-month (`mode` = 'YYYY-MM') and day-by-day (`mode` = 'YYYY-MM-DD') attempts. */
export const AUTO_REPORT_CHARTS = {
  monthly: { id: 'monthly', title: 'Aylar üzrə ödəniş cəhdləri' },
  daily: { id: 'daily', title: 'Günlər üzrə ödəniş cəhdləri' },
}
