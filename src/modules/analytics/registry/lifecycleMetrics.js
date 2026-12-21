import {
  COMPLETED_DURATION_BUCKETS,
  cumulativeIndicatorsOf,
  durationBucket,
  RECENCY_BUCKETS,
  REGISTRATION_TENURE_BUCKETS,
  TENURE_BUCKETS,
  UNKNOWN_DURATION,
} from '../services/lifecycle/durations'
import { zonedTimeToUtc } from '../utils/dates'

/**
 * Subscription lifecycle metric registry (spec v2.2 PART 2). Every card and chart is defined
 * once here: its base (which lifecycle rows it counts), its classifier and its labels. The
 * aggregates and the drill-down use the SAME functions, so a chart bucket always equals the
 * number of rows its detail list returns.
 */

export const LIFECYCLE_METRIC_VERSION = 1

/** Computed from the main base (the same `demo` dataset as every panel). */
export const LIFECYCLE_DATASET = 'demo'

/**
 * Populations offered (PART 2 §2). FREE_ONLY is not offered: in the real system every access is
 * paid, so a free-only user does not exist (user, 04.12.2026).
 */
export const POPULATIONS = ['ALL', 'EVER_PAID']
export const POPULATION_LABELS = {
  ALL: 'Bütün istifadəçilər',
  EVER_PAID: 'Ən azı bir dəfə ödəniş edənlər',
}

export const ACCESS_STATUS_LABELS = { ACTIVE: 'Aktiv', INACTIVE: 'Aktiv deyil', UNKNOWN: 'Naməlum' }

export const SEGMENT_LABELS = {
  ACTIVE: 'Aktiv',
  FORMER: 'Əvvəllər istifadə edib',
  NEVER_PAID: 'Qoşulub, pulu çıxmayıb',
  NEVER_SUBSCRIBED: 'Heç vaxt istifadə etməyib',
  UNKNOWN: 'Naməlum',
}

/**
 * Why access stopped — the real system has three ways (user, 06.12.2026): the user deactivated
 * (the subscription is deleted), the admin / call center deactivated it, or the money was not
 * taken → "Balans yoxdur" (a period that ended, a failed card charge and an insufficient balance
 * all land there). OTHER = an unrecognised code; UNKNOWN = not known.
 */
export const END_REASON_LABELS = {
  USER_CANCELLED: 'İstifadəçi deaktiv edib',
  NO_BALANCE: 'Balans yoxdur',
  ADMIN_DEACTIVATED: 'Admin / call center deaktiv edib',
  OTHER: 'Digər',
  UNKNOWN: 'Naməlum',
}

/**
 * Avtomobillər and Vəsiqələr: a subscription the user or the admin deactivates is deleted, so the
 * reason reads "silib" there (18.12.2026) — the page's tree has "Silinən", not "Deaktiv edib".
 */
const DELETED_END_REASON_LABELS = {
  USER_CANCELLED: 'İstifadəçi silib',
  ADMIN_DEACTIVATED: 'Admin / call center silib',
}
const DELETING_SERVICES = ['VEHICLES', 'LICENSES']

/** Why access stopped, named as the service names it. */
export const endReasonLabel = (reason, service) =>
  (DELETING_SERVICES.includes(service) ? DELETED_END_REASON_LABELS[reason] : undefined) ?? END_REASON_LABELS[reason]

export const BILLING_STATUS_LABELS = {
  PAID: 'Ödənilib',
  PAYMENT_FAILED: 'Ödəniş alınmayıb',
  PENDING: 'Gözləmədə',
  NOT_REQUIRED: 'Ödəniş tələb olunmur',
  UNKNOWN: 'Naməlum',
}

const UNKNOWN_BUCKET = { id: UNKNOWN_DURATION, label: 'Naməlum' }
const withUnknown = (buckets) => [...buckets.map(({ id, label }) => ({ id, label })), UNKNOWN_BUCKET]
const labelled = (labels, ids) => ids.map((id) => ({ id, label: labels[id] }))

/** Population filter (PART 2 §2). */
export function inPopulation(row, population) {
  if (population === 'EVER_PAID') return row.hasEverPaid
  return true
}

const isActive = (r) => r.lifecycleSegment === 'ACTIVE'
const isFormer = (r) => r.lifecycleSegment === 'FORMER'

/* ---------- Cards ---------- */

export const LIFECYCLE_CARDS = [
  { id: 'active', label: 'Aktiv istifadəçilər', description: 'Vəziyyət tarixinin sonunda xidmətə çıxışı olanlar.', predicate: isActive },
  { id: 'everUsed', label: 'Ən azı bir dəfə istifadə edənlər', description: 'Xidmətdən ən azı bir dəfə istifadə edənlər — vəziyyət tarixində aktiv olsun və ya olmasın.', predicate: (r) => r.observedPeriodCount > 0 },
  { id: 'former', label: 'Əvvəllər istifadə edib, dayanıb', description: 'Keçmişdə aktiv olub, vəziyyət tarixində aktiv olmayanlar.', predicate: isFormer },
  {
    id: 'neverSubscribed',
    label: 'Heç vaxt istifadə etməyənlər',
    description: 'Qeydiyyatdan keçib, xidmətə heç vaxt qoşulmayanlar.',
    predicate: (r) => r.lifecycleSegment === 'NEVER_SUBSCRIBED',
    applicable: (population) => population === 'ALL',
  },
  {
    id: 'singlePeriodInactive',
    label: 'Bir dəfə istifadə edib, qayıtmayıb',
    description: 'Yalnız bir dəfə aktiv olub, sonra dayandırıb və geri qayıtmayanlar.',
    predicate: (r) => isFormer(r) && r.subscriptionPeriodCount === 1,
  },
  {
    id: 'returningActive',
    label: 'Qayıdıb yenidən aktiv olanlar',
    description: 'Əvvəl dayandırıb, sonra yenidən aktivləşdirənlər (özü və ya call center vasitəsilə).',
    predicate: (r) => isActive(r) && r.hasConfirmedReactivation,
  },
]

/** Whole population (the "Ümumi istifadəçilər" summary card); drill-down lists every user. */
export const LIFECYCLE_TOTAL_CARD = {
  id: 'total',
  label: 'Ümumi istifadəçilər',
  description: 'Seçilmiş populyasiyada vəziyyət tarixinədək qeydiyyatdan keçmiş bütün istifadəçilər.',
  predicate: () => true,
}

/**
 * Status tree of every tab (user, 09.12.2026 — the same counts as the Ümumi panel, Ümumi
 * statistika): the rows that subscribed and where they are now, by the last
 * status — Aktiv, Balans yoxdur (Gözləmədə too: still on, the money not taken) or Deaktiv (deleted
 * by the user / admin / call center). The parts sum to the total. Premium / İmtahan: users (one
 * open subscription each); Avtomobillər / Vəsiqələr: subscriptions (every row is subscribed).
 */
const isSubscribed = (r) => r.lifecycleSegment === 'ACTIVE' || r.lifecycleSegment === 'FORMER' || r.lifecycleSegment === 'NEVER_PAID'
const isOpenNow = (r) => r.openSpans.some((s) => s.endMs === null)
/**
 * Does the row exist in the base at the as-of date? Avtomobillər: a deleted vehicle is gone from
 * the real DB (user, 09.12.2026) — not counted in the as-of state; its past months still count.
 */
export const existsAtAsOf = (r) => r.service !== 'VEHICLES' || isOpenNow(r)
export const SUBSCRIBED_CARD = {
  id: 'subscribed',
  label: 'Qoşulanlar',
  description: 'Ən azı bir dəfə abunə olanlar — pulu çıxsın və ya çıxmasın.',
  predicate: isSubscribed,
}
/** The parts; 'active' is the "Aktiv" card itself (same predicate, same list). */
export const SUBSCRIBED_PARTS = [
  { id: 'active', label: 'Aktiv', description: 'abunəlik Aktivdir, pul çıxıb', predicate: isActive },
  {
    id: 'noBalance',
    label: 'Balans yoxdur',
    description: 'abunəlik açıqdır, pul çıxmayıb (Balans yoxdur / Gözləmədə)',
    predicate: (r) => isSubscribed(r) && !isActive(r) && isOpenNow(r),
  },
  {
    id: 'deactivated',
    label: 'Deaktiv edib',
    description: 'abunəlik silinib (özü və ya admin / call center)',
    predicate: (r) => isSubscribed(r) && !isActive(r) && !isOpenNow(r),
  },
]
/**
 * Premium history (user, 09.12.2026): every subscribed user (same total as the status tree) by how
 * many times they were Aktiv and whether they are active now — four parts, no overlap:
 * active since the first time / active after returning (= Aktiv above) / not active, Aktiv once /
 * not active, Aktiv several times (= Balans yoxdur + Deaktiv above). "Several times" is mostly ONE
 * subscription going Aktiv → Balans yoxdur → Aktiv (audit 09.12.2026: 92%), so the wording is
 * "aktiv olub", never "qoşulub". Joined but never charged (user, 12.12.2026): a fifth part of its
 * own — they were never Aktiv, so they are not "Aktiv once" (status: Balans yoxdur or deleted).
 */
const isSubscribedInactive = (r) => isSubscribed(r) && !isActive(r)
const ACTIVE_FIRST_CARD = {
  id: 'activeFirst',
  label: 'Aktiv, ilk dəfədən davam edir',
  description: 'ilk dəfə aktiv olandan bəri dayanmayıb',
  predicate: (r) => isActive(r) && !r.hasConfirmedReactivation,
}
const ONCE_INACTIVE_CARD = {
  id: 'onceInactive',
  label: 'Bir dəfə aktiv olub, qayıtmayıb',
  description: 'yalnız bir dəfə aktiv olub, dayanıb və bir daha aktiv olmayıb',
  predicate: (r) => isSubscribedInactive(r) && r.observedPeriodCount === 1,
}
const NEVER_ACTIVE_CARD = {
  id: 'neverActive',
  label: 'Heç vaxt aktiv olmayıb',
  description: 'qoşulub, amma pulu bir dəfə də çıxmayıb (Balans yoxdur və ya silinib)',
  predicate: (r) => isSubscribedInactive(r) && r.observedPeriodCount === 0,
}
const MULTI_INACTIVE_CARD = {
  id: 'multiInactive',
  label: 'Bir neçə dəfə aktiv olub, yenə dayanıb',
  description: 'dayanıb (balans bitib və ya deaktiv edib), qayıdıb, sonra yenə dayanıb',
  predicate: (r) => isSubscribedInactive(r) && r.observedPeriodCount > 1,
}
/** The five parts of the history tree ("Qayıdıb" is the shared card; its tree label differs). */
export const HISTORY_PARTS = [
  { id: 'activeFirst', label: ACTIVE_FIRST_CARD.label, description: ACTIVE_FIRST_CARD.description },
  { id: 'returningActive', label: 'Qayıdıb, yenə aktivdir', description: 'dayanıb (balans bitib və ya deaktiv edib), sonra yenə aktiv olub' },
  { id: 'onceInactive', label: ONCE_INACTIVE_CARD.label, description: ONCE_INACTIVE_CARD.description },
  { id: 'multiInactive', label: MULTI_INACTIVE_CARD.label, description: MULTI_INACTIVE_CARD.description },
  { id: 'neverActive', label: NEVER_ACTIVE_CARD.label, description: NEVER_ACTIVE_CARD.description },
]
/** Tree card values computed by the summary on every tab (besides the six shared cards). */
export const HISTORY_CARDS = [ACTIVE_FIRST_CARD, ONCE_INACTIVE_CARD, MULTI_INACTIVE_CARD, NEVER_ACTIVE_CARD]
const TREE_CARDS = [SUBSCRIBED_CARD, ...SUBSCRIBED_PARTS.slice(1), ...HISTORY_CARDS]

/** Card by id (the six cards + the total card + the trees' cards). */
export const lifecycleCardById = (id) =>
  id === LIFECYCLE_TOTAL_CARD.id ? LIFECYCLE_TOTAL_CARD : (LIFECYCLE_CARDS.find((c) => c.id === id) ?? TREE_CARDS.find((c) => c.id === id))

/* ---------- Counting unit and its wording ---------- */

/**
 * What one row is (user, 06.12.2026): a USER for Premium / İmtahan (one open subscription per
 * user), a SUBSCRIPTION for Avtomobil / Vəsiqələr (a user may have several at once; each car /
 * license subscription counts on its own, like the panels' subscription counts).
 */
export const LIFECYCLE_UNITS = { PREMIUM: 'USER', EXAM: 'USER', VEHICLES: 'SUBSCRIPTION', LICENSES: 'SUBSCRIPTION' }

const USER_TEXTS = {
  unit: 'USER',
  noun: 'istifadəçi',
  total: { label: LIFECYCLE_TOTAL_CARD.label, description: LIFECYCLE_TOTAL_CARD.description },
  cards: Object.fromEntries(LIFECYCLE_CARDS.map((c) => [c.id, { label: c.label, description: c.description }])),
  segments: { ACTIVE: SEGMENT_LABELS.ACTIVE, FORMER: SEGMENT_LABELS.FORMER, NEVER_SUBSCRIBED: SEGMENT_LABELS.NEVER_SUBSCRIBED, UNKNOWN: SEGMENT_LABELS.UNKNOWN },
  segmentNotes: {
    ACTIVE: 'vəziyyət tarixində xidmətə çıxışı var',
    FORMER: 'əvvəl istifadə edib, vəziyyət tarixində aktiv deyil',
    NEVER_SUBSCRIBED: 'xidmətə heç vaxt qoşulmayıb',
    UNKNOWN: 'tarixçə natamam olduğu üçün müəyyən edilmir',
  },
  populations: POPULATION_LABELS,
  /** Month-flow group / category labels and chart titles that differ from the registry's. */
  groups: {},
  categories: {},
  chartTitles: {},
  created: 'Qeydiyyat tarixi',
}

const SUBSCRIPTION_TEXTS = {
  unit: 'SUBSCRIPTION',
  noun: 'abunəlik',
  total: { label: 'Ümumi abunəliklər', description: 'Seçilmiş populyasiyada vəziyyət tarixinədək əlavə olunmuş bütün abunəliklər (silinənlər daxil).' },
  cards: {
    active: { label: 'Aktiv abunəliklər', description: 'Vəziyyət tarixinin sonunda Aktiv olan abunəliklər (pul çıxıb).' },
    everUsed: { label: 'Ən azı bir dəfə aktiv olmuş abunəliklər', description: 'Ən azı bir dəfə Aktiv olub — vəziyyət tarixində aktiv olsun və ya olmasın.' },
    former: { label: 'Əvvəllər aktiv olub, dayanıb', description: 'Keçmişdə Aktiv olub, vəziyyət tarixində aktiv olmayan abunəliklər.' },
    neverSubscribed: { label: 'Heç vaxt aktiv olmayan abunəliklər', description: 'Əlavə olunub, amma heç vaxt Aktiv olmayıb (pul çıxmayıb).' },
    singlePeriodInactive: { label: 'Bir dəfə aktiv olub, bərpa olunmayıb', description: 'Yalnız bir dəfə Aktiv olub, sonra dayanıb və yenidən aktivləşməyib.' },
    returningActive: { label: 'Yenidən aktivləşən abunəliklər', description: 'Əvvəl dayanıb, sonra yenidən Aktiv olub (istifadəçi və ya call center) və vəziyyət tarixində aktivdir.' },
  },
  segments: { ACTIVE: 'Aktiv', FORMER: 'Əvvəllər aktiv olub', NEVER_SUBSCRIBED: 'Heç vaxt aktiv olmayıb', UNKNOWN: 'Naməlum' },
  segmentNotes: {
    ACTIVE: 'vəziyyət tarixində Aktivdir',
    FORMER: 'əvvəl Aktiv olub, vəziyyət tarixində aktiv deyil',
    NEVER_SUBSCRIBED: 'əlavə olunub, heç vaxt Aktiv olmayıb',
    UNKNOWN: 'tarixçə natamam olduğu üçün müəyyən edilmir',
  },
  populations: { ALL: 'Bütün abunəliklər', EVER_PAID: 'Ən azı bir dəfə ödənilənlər' },
  groups: { REGISTERED: 'Yeni əlavə olunan' },
  categories: { REGISTERED: 'Yeni əlavə olunan', NEW: 'İlk dəfə aktiv olan', RETURNING: 'Yenidən aktivləşən', ...DELETED_END_REASON_LABELS },
  chartTitles: { frequencyFlow: 'Deaktiv olanlar — neçə dəfə aktiv olub' },
  created: 'Əlavə olunub',
}

/** Labels of the two trees' cards (drill-down titles); `subscribed` = the subscribed group's label. */
const treeCardTexts = (subscribed, partTexts = {}) => ({
  [SUBSCRIBED_CARD.id]: { label: subscribed, description: SUBSCRIBED_CARD.description },
  ...Object.fromEntries(HISTORY_CARDS.map((c) => [c.id, { label: c.label, description: c.description }])),
  // the status parts ('active' keeps its own card title)
  ...Object.fromEntries(
    SUBSCRIBED_PARTS.slice(1).map((p) => {
      const t = { ...p, ...partTexts[p.id] }
      return [p.id, { label: `${subscribed} — ${t.label}`, description: t.description }]
    }),
  ),
})

/**
 * Vəsiqələr (user, 14.12.2026): a deactivated license subscription is deleted ~5 minutes later —
 * its part is "Silinən", as on the Ümumi panel and every list.
 */
const LICENSE_PART_TEXTS = {
  deactivated: { label: 'Silinən', description: 'abunəlik silinib: deaktiv edilən abunəlik 5 dəqiqə sonra avtomatik silinir' },
}

/** Avtomobillər / Vəsiqələr have no "Deaktiv" status (user, 21.12.2026) — the history says "dayanıb". */
const SUBSCRIPTION_HISTORY_TEXTS = {
  returningActive: { description: 'dayanıb, sonra yenə aktiv olub' },
  multiInactive: { label: MULTI_INACTIVE_CARD.label, description: 'dayanıb, qayıdıb, sonra yenə dayanıb' },
}

/**
 * Premium / İmtahan (user, 09.12.2026): Ümumi istifadəçilər = Heç vaxt qoşulmayıb + Qoşulanlar;
 * "joined, never charged" is Balans yoxdur in the real system — no group of its own.
 */
const userServiceTexts = (dative) => ({
  ...USER_TEXTS,
  subscribed: `${dative} qoşulanlar`,
  cards: {
    ...USER_TEXTS.cards,
    neverSubscribed: { label: 'Heç vaxt qoşulmayanlar', description: `Qeydiyyatdan keçib, ${dative} heç vaxt abunə olmayanlar.` },
    ...treeCardTexts(`${dative} qoşulanlar`),
  },
  segments: { ACTIVE: SEGMENT_LABELS.ACTIVE, FORMER: SEGMENT_LABELS.FORMER, NEVER_PAID: SEGMENT_LABELS.NEVER_PAID, NEVER_SUBSCRIBED: 'Heç vaxt qoşulmayıb', UNKNOWN: SEGMENT_LABELS.UNKNOWN },
  segmentNotes: {
    ...USER_TEXTS.segmentNotes,
    NEVER_PAID: 'abunə olub, pul heç vaxt çıxmayıb (Balans yoxdur / Gözləmədə)',
    NEVER_SUBSCRIBED: `${dative} heç vaxt abunə olmayıb`,
  },
  categories: { NEVER_SUBSCRIBED: 'Heç vaxt qoşulmayıb' },
})
const PREMIUM_TEXTS = userServiceTexts('Premium-a')
const EXAM_TEXTS = userServiceTexts('İmtahana')

/**
 * Vəsiqələr: every subscription is a row of the tree (Ümumi abunəliklər = Aktiv + Balans yoxdur +
 * Deaktiv). Like Premium (user, 10.12.2026) the status tree starts from all users: Ümumi
 * istifadəçilər = without a license subscription + with one; the latter's subscriptions below.
 */
const LICENSE_TEXTS = {
  ...SUBSCRIPTION_TEXTS,
  subscribed: SUBSCRIPTION_TEXTS.total.label,
  owners: {
    label: 'Vəsiqəyə qoşulanlar',
    note: 'ən azı bir vəsiqə abunəsi olub · aşağıda onların abunəlikləri',
    none: 'Heç vaxt vəsiqəyə qoşulmayıb',
    noneNote: 'heç bir vəsiqə abunəsi olmayıb',
    parts: 'bu istifadəçilərin abunəlikləri, hər vəsiqə ayrıca',
  },
  partTexts: LICENSE_PART_TEXTS,
  historyTexts: SUBSCRIPTION_HISTORY_TEXTS,
  cards: { ...SUBSCRIPTION_TEXTS.cards, ...treeCardTexts(SUBSCRIPTION_TEXTS.total.label, LICENSE_PART_TEXTS), multiInactive: SUBSCRIPTION_HISTORY_TEXTS.multiInactive },
  segments: { ...SUBSCRIPTION_TEXTS.segments, NEVER_PAID: 'Heç vaxt aktiv olmayıb' },
  segmentNotes: { ...SUBSCRIPTION_TEXTS.segmentNotes, NEVER_PAID: 'əlavə olunub, heç vaxt Aktiv olmayıb' },
}
/** Avtomobillər: a deleted vehicle is gone from the real DB — Ümumi abunəliklər = Aktiv + Balans yoxdur. */
const VEHICLE_HISTORY_TEXTS = {
  ...SUBSCRIPTION_HISTORY_TEXTS,
  // deleted vehicles are not among these rows (17.12.2026), so "never Aktiv" is always Balans yoxdur here
  neverActive: { label: NEVER_ACTIVE_CARD.label, description: 'qoşulub, amma pulu bir dəfə də çıxmayıb (Balans yoxdur)' },
}
const VEHICLE_TEXTS = {
  ...LICENSE_TEXTS,
  historyTexts: VEHICLE_HISTORY_TEXTS,
  cards: { ...LICENSE_TEXTS.cards, neverActive: VEHICLE_HISTORY_TEXTS.neverActive },
  owners: {
    label: 'Avtomobil abunəsi olanlar',
    note: 'vəziyyət tarixində ən azı bir avtomobil abunəsi var · aşağıda onların abunəlikləri',
    none: 'Avtomobil abunəsi yoxdur',
    noneNote: 'heç vaxt avtomobil əlavə etməyib və ya avtomobilləri silinib',
    parts: 'bu istifadəçilərin abunəlikləri, hər avtomobil ayrıca',
  },
  total: { label: 'Ümumi abunəliklər', description: 'Vəziyyət tarixində bazada olan maşın abunəlikləri. Silinən maşın bazadan silinir, sayılmır.' },
}

const TEXTS_BY_SERVICE = { PREMIUM: PREMIUM_TEXTS, EXAM: EXAM_TEXTS, VEHICLES: VEHICLE_TEXTS, LICENSES: LICENSE_TEXTS }

/** Labels of the page for a service (its counting unit and its tree). */
export const lifecycleTextsOf = (service) => TEXTS_BY_SERVICE[service] ?? USER_TEXTS

/* ---------- Charts ---------- */

const TENURE_FIELDS = {
  firstActivation: ['timeSinceFirstActivationMs', 'timeSinceFirstActivationErrorMs'],
  currentContinuous: ['currentActiveDurationMs', 'currentActiveDurationErrorMs'],
  totalActive: ['totalActiveDurationMs', 'totalActiveDurationErrorMs'],
}
const COMPLETED_FIELDS = {
  lastCompletedPeriod: ['lastCompletedPeriodDurationMs', 'lastCompletedPeriodDurationErrorMs'],
  firstPeriod: ['firstPeriodDurationMs', 'firstPeriodDurationErrorMs'],
  totalActive: ['totalActiveDurationMs', 'totalActiveDurationErrorMs'],
}

export const TENURE_MODES = Object.keys(TENURE_FIELDS)
export const TENURE_MODE_LABELS = {
  firstActivation: 'İlk aktivləşmədən bəri',
  currentContinuous: 'Cari fasiləsiz dövr',
  totalActive: 'Ümumi aktiv müddət',
}
export const COMPLETED_DURATION_MODES = Object.keys(COMPLETED_FIELDS)
export const COMPLETED_DURATION_MODE_LABELS = {
  lastCompletedPeriod: 'Son bitmiş dövr',
  firstPeriod: 'İlk dövr',
  totalActive: 'Ümumi aktiv müddət',
}

const byFields = (row, [value, error], buckets) => durationBucket(row[value], row[error], buckets)

const FREQUENCY_BUCKETS = [
  { id: 'P1', label: '1 dəfə', min: 1, max: 2 },
  { id: 'P2', label: '2 dəfə', min: 2, max: 3 },
  { id: 'P3_PLUS', label: '3+ dəfə', min: 3, max: Infinity },
]
function frequencyBucket(count) {
  if (count === null || count === undefined) return 'UNKNOWN'
  return FREQUENCY_BUCKETS.find((b) => count >= b.min && count < b.max)?.id ?? 'UNKNOWN'
}

const END_REASONS = Object.keys(END_REASON_LABELS)

/* ---------- Monthly movement ---------- */

export const MOVEMENT_MONTHS = 12

/** Calendar months ('YYYY-MM') ending with the as-of month; none before the history starts. */
export function movementMonthsOf(asOf, historyFrom, count = MOVEMENT_MONTHS) {
  let y = Number(asOf.slice(0, 4))
  let m = Number(asOf.slice(5, 7))
  const out = []
  for (let n = 0; n < count; n += 1) {
    const id = `${y}-${String(m).padStart(2, '0')}`
    if (id < historyFrom.slice(0, 7)) break
    out.unshift(id)
    m -= 1
    if (m === 0) {
      m = 12
      y -= 1
    }
  }
  return out
}

/** Previous calendar month of 'YYYY-MM'. */
export function previousMonth(month) {
  const y = Number(month.slice(0, 4))
  const m = Number(month.slice(5, 7))
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

const monthBoundsCache = new Map()
/** Half-open UTC bounds of a calendar month in Asia/Baku. */
function monthBoundsMs(month) {
  let b = monthBoundsCache.get(month)
  if (!b) {
    const y = Number(month.slice(0, 4))
    const m = Number(month.slice(5, 7))
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
    b = { startMs: zonedTimeToUtc(`${month}-01`).getTime(), endMs: zonedTimeToUtc(`${next}-01`).getTime() }
    monthBoundsCache.set(month, b)
  }
  return b
}

export const MOVEMENT_LABELS = {
  REGISTERED: 'Qeydiyyatdan keçən',
  ACTIVATED: 'Aktiv olan',
  NEW: 'Yeni (ilk dəfə)',
  RETURNING: 'Qayıdan',
  STOPPED: 'Deaktiv olan',
  ACTIVE_END: 'Ay sonu aktiv',
}

/** Is the user active at instant `ms` (a period covers it)? */
const activeAt = (row, ms) => row.periods.some((p) => p.startMs <= ms && (p.endMs === null || p.endMs > ms))

/**
 * What a user did in the month (each user at most once per category; periods are clipped at the
 * as-of cutoff, so the current month runs up to the as-of date). Everything that happened IN the
 * month counts (user, 10.12.2026 — a user who deactivated and came back in the same
 * month is both a deactivation and a return, as on getSubscriptionSummary; but see the identity rule below):
 * - registered: registered in the month;
 * - first: the first-ever period started in it (complete history only) → "Yeni";
 *   returned: otherwise the last later period that started in it ({ p, i }) → "Qayıdan";
 * - stopped: a period that ended in it ({ p, i }) — the last one deactivated by the user / admin
 *   when there is one (= getSubscriptionSummary "Aktiv ikən" deletions), otherwise the last one;
 * - activeStart / activeEnd: active at the month's first / last instant.
 */
export function monthEventsOf(row, month) {
  // Memoized per row and month: every month chart (and its 12 months, the month starts and ends)
  // asks for the same events — computing them once keeps the Avtomobillər tab fast (bug 9).
  // Kept on the row itself (hidden, not enumerable): far faster than a WeakMap lookup per row × month.
  let byMonth = row[MONTH_EVENTS]
  if (!byMonth) Object.defineProperty(row, MONTH_EVENTS, { value: (byMonth = new Map()) })
  let events = byMonth.get(month)
  if (!events) byMonth.set(month, (events = computeMonthEvents(row, month)))
  return events
}

const MONTH_EVENTS = Symbol('monthEvents')


function computeMonthEvents(row, month) {
  const { startMs, endMs } = monthBoundsMs(month)
  const inMonth = (ms) => ms !== null && ms >= startMs && ms < endMs
  let first = null
  let returned = null
  let stopped = null
  let deactivated = null
  row.periods.forEach((p, i) => {
    if (inMonth(p.startMs)) {
      if (i === 0 && row.firstActivatedAt !== null) first = p
      else if (i > 0) returned = { p, i }
    }
    if (inMonth(p.endMs)) {
      stopped = { p, i }
      if (p.endReason === 'USER_CANCELLED' || p.endReason === 'ADMIN_DEACTIVATED') deactivated = { p, i }
    }
  })
  if (first) returned = null
  if (deactivated) stopped = deactivated
  const activeStart = activeAt(row, startMs - 1)
  const activeEnd = activeAt(row, endMs - 1)
  // The month's identity (user, 12.12.2026): Aktiv olan − Deaktiv olan = Aktivlərdə dəyişmə
  // (end − start), every month, every tab. A row that both started and ended a period in the month
  // counts by where it finished: Aktiv at the start, not at the end → only Deaktiv olan; not Aktiv
  // at the start, Aktiv at the end → only Aktiv olan. Same at both ends → both (the change is 0).
  // `stoppedBack`: the stop left out that way — deactivated in the month but Aktiv again at its end
  // (getSubscriptionSummary still counts that deletion; the note under the chart adds it back).
  let stoppedBack = null
  if (stopped && (first || returned)) {
    if (activeStart && !activeEnd) returned = null
    else if (!activeStart && activeEnd) {
      stoppedBack = stopped
      stopped = null
    }
  }
  return { registered: inMonth(row.registeredAtMs ?? Date.parse(row.registeredAt)), first, returned, stopped, stoppedBack, activeStart, activeEnd }
}

const deactivatedByUserOrAdmin = (s) => Boolean(s && (s.p.endReason === 'USER_CANCELLED' || s.p.endReason === 'ADMIN_DEACTIVATED'))

/**
 * Deactivated by the user / admin from Aktiv in the month, but Aktiv again at its end: left out of
 * "Deaktiv olan" by the month identity; getSubscriptionSummary "Aktiv ikən" still counts that deletion.
 */
export const deactivatedButBackIn = (row, month) => deactivatedByUserOrAdmin(monthEventsOf(row, month).stoppedBack)

/**
 * Deleted (Avtomobillər / Vəsiqələr) or deactivated (Premium / İmtahan) in the month while NOT
 * Aktiv — from Balans yoxdur / Gözləmədə (user, 10.12.2026). Such a row had already stopped being
 * Aktiv, so it is not a "Deaktiv olan" of the month; getSubscriptionSummary counts it in "Silinən" /
 * "Deaktiv edən" as "Balans yoxdur ikən". A row that also deactivated from Aktiv in the month
 * counts there only (as on getSubscriptionSummary). Sum with the month's "Deaktiv olan" (istifadəçi + admin)
 * = getSubscriptionSummary "Silinən" / "Deaktiv edən" of that month.
 */
export function deletedNotActiveIn(row, month) {
  const e = monthEventsOf(row, month)
  if (deactivatedByUserOrAdmin(e.stopped) || deactivatedByUserOrAdmin(e.stoppedBack)) return false
  const { startMs, endMs } = monthBoundsMs(month)
  // an open span (Aktiv / Balans yoxdur / Gözləmədə) ended — deleted — with no Aktiv period ending then
  return row.openSpans.some((s) => s.endMs !== null && s.endMs >= startMs && s.endMs < endMs && !row.periods.some((p) => p.endMs === s.endMs))
}

/**
 * The month's movement categories of a user (API getMonthlyMovement; same events as the main
 * chart): REGISTERED, ACTIVATED (= NEW or RETURNING), NEW, RETURNING, STOPPED, ACTIVE_END.
 * The current month's ACTIVE_END equals "Aktiv".
 */
export function movementOf(row, month) {
  const e = monthEventsOf(row, month)
  return [
    ...(e.registered ? ['REGISTERED'] : []),
    ...(e.first || e.returned ? ['ACTIVATED'] : []),
    ...(e.first ? ['NEW'] : []),
    ...(e.returned ? ['RETURNING'] : []),
    ...(e.stopped ? ['STOPPED'] : []),
    ...(e.activeEnd ? ['ACTIVE_END'] : []),
  ]
}

const reasonOf = (p) => (END_REASONS.includes(p.endReason) ? p.endReason : 'UNKNOWN')

/** Group labels of the month-flow charts (a group = one column per month, its categories stacked). */
export const FLOW_GROUP_LABELS = {
  REGISTERED: 'Qeydiyyatdan keçən',
  ACTIVATED: 'Aktiv olan',
  DEACTIVATED: 'Deaktiv olan',
  ACTIVE_END: 'Ay sonu aktiv',
  OPEN_END: 'Ay sonu Aktiv + Balans yoxdur',
}

/** The month's end instant — the as-of cutoff in the current month. */
const monthEndAt = (row, month) => Math.min(monthBoundsMs(month).endMs, row.cutoffMs)

/** Is the subscription on (Aktiv / Balans yoxdur / Gözləmədə) at the month's end? */
const openAtMonthEnd = (row, month) => {
  const ms = monthEndAt(row, month) - 1
  return row.openSpans.some((s) => s.startMs <= ms && (s.endMs === null || s.endMs > ms))
}

/** How long a user had been in the base (since registration) at the month's end; registration time is exact. */
const registrationTenureOf = (row, month) => durationBucket(monthEndAt(row, month) - Date.parse(row.registeredAt), 0, REGISTRATION_TENURE_BUCKETS)

const inGroup = (group, list) => list.map((c) => ({ ...c, group }))

/**
 * Chart definitions. `base(row)` = rows the chart counts; `classify(row, mode)` = bucket id.
 * Every row in the base lands in exactly one bucket, so the bucket sum equals the base.
 */
export const LIFECYCLE_CHARTS = {
  tenure: {
    id: 'tenure',
    title: 'Aktiv istifadəçilərin xidmətdə olma müddəti',
    base: isActive,
    modes: TENURE_MODES,
    defaultMode: 'firstActivation',
    categories: withUnknown(TENURE_BUCKETS),
    classify: (r, mode) => byFields(r, TENURE_FIELDS[mode] ?? TENURE_FIELDS.firstActivation, TENURE_BUCKETS),
  },
  cumulative: {
    id: 'cumulative',
    title: 'İlk aktivləşməyə görə kumulativ göstəricilər',
    base: isActive,
    categories: [
      { id: 'LAST_1M', label: 'Son 1 ay' },
      { id: 'LAST_3M', label: 'Son 3 ay' },
      { id: 'LAST_6M', label: 'Son 6 ay' },
      { id: 'LAST_12M', label: 'Son 12 ay' },
      { id: 'OLDER_1Y', label: '1 il və daha əvvəl' },
      { id: 'UNKNOWN', label: 'İlk aktivləşməsi naməlum' },
    ],
    // Overlapping (a row may be in several); only LAST_12M + OLDER_1Y + UNKNOWN partition the base.
    overlapping: true,
    classifyAll: (r) => cumulativeIndicatorsOf(r.timeSinceFirstActivationMs, r.timeSinceFirstActivationErrorMs),
  },
  userBase: {
    id: 'userBase',
    title: 'İstifadəçi bazasının bölgüsü',
    base: () => true,
    categories: labelled(SEGMENT_LABELS, ['ACTIVE', 'FORMER', 'NEVER_PAID', 'NEVER_SUBSCRIBED', 'UNKNOWN']),
    classify: (r) => r.lifecycleSegment,
  },
  frequency: {
    id: 'frequency',
    title: 'Keçmiş istifadəçilər — neçə dəfə istifadə edib',
    base: isFormer,
    categories: [...FREQUENCY_BUCKETS.map(({ id, label }) => ({ id, label })), UNKNOWN_BUCKET],
    classify: (r) => frequencyBucket(r.subscriptionPeriodCount),
  },
  completedDuration: {
    id: 'completedDuration',
    title: 'Keçmiş istifadəçilər — nə qədər müddət istifadə edib',
    base: isFormer,
    modes: COMPLETED_DURATION_MODES,
    defaultMode: 'lastCompletedPeriod',
    categories: withUnknown(COMPLETED_DURATION_BUCKETS),
    classify: (r, mode) => byFields(r, COMPLETED_FIELDS[mode] ?? COMPLETED_FIELDS.lastCompletedPeriod, COMPLETED_DURATION_BUCKETS),
  },
  churnRecency: {
    id: 'churnRecency',
    title: 'Xidməti dayandırandan bəri keçən müddət',
    base: isFormer,
    categories: withUnknown(RECENCY_BUCKETS),
    classify: (r) => durationBucket(r.timeSinceStopMs, r.timeSinceStopErrorMs, RECENCY_BUCKETS),
  },
  deactivationReason: {
    id: 'deactivationReason',
    title: 'Son dayanmanın səbəbi',
    base: isFormer,
    categories: labelled(END_REASON_LABELS, END_REASONS),
    classify: (r) => (END_REASONS.includes(r.lastDeactivationReason) ? r.lastDeactivationReason : 'UNKNOWN'),
  },
  composition: {
    id: 'composition',
    title: 'Aktiv istifadəçilərin tərkibi',
    base: isActive,
    categories: [
      { id: 'FIRST_PERIOD', label: 'İlk dövründə olanlar' },
      { id: 'RETURNING', label: 'Qayıdıb aktiv olanlar' },
      UNKNOWN_BUCKET,
    ],
    classify: (r) => {
      if (r.hasConfirmedReactivation) return 'RETURNING'
      if (r.subscriptionPeriodCount === 1) return 'FIRST_PERIOD'
      return 'UNKNOWN'
    },
  },
  monthly: {
    id: 'monthly',
    title: 'Aylıq hərəkət',
    base: () => true, // REGISTERED counts users who never subscribed too
    // mode = the month ('YYYY-MM'); categories overlap (one user may return and stop in a month).
    categories: labelled(MOVEMENT_LABELS, Object.keys(MOVEMENT_LABELS)),
    overlapping: true,
    classifyAll: (r, month) => movementOf(r, month),
  },
  ...flowCharts(),
}

/**
 * Month-flow charts (06.12.2026): the page shows every chart month by month — what happened IN
 * the month (who became active, who deactivated and why / after how long), never a state at a
 * date. `mode` = the month ('YYYY-MM'). Each category's count = its drill-down list. A user counts
 * once per category; groups (= separate columns of a month) may share a user (returned and
 * deactivated in the same month).
 */
function flowCharts() {
  const flow = (id, title, groups, categories, classify) => ({
    id,
    title,
    monthFlow: true,
    base: () => true,
    groups,
    categories,
    overlapping: true,
    classifyAll: (r, month) => classify(monthEventsOf(r, month), r, month),
  })
  const activated = inGroup('ACTIVATED', [
    { id: 'NEW', label: 'Yeni (ilk dəfə)' },
    { id: 'RETURNING', label: 'Qayıdan' },
  ])
  const joins = (e) => [...(e.first ? ['NEW'] : []), ...(e.returned ? ['RETURNING'] : [])]
  const charts = [
    // The page's main chart: everything that happened in the month, one column per group.
    flow(
      'monthlyFlow',
      'Aylıq hərəkət',
      ['REGISTERED', 'ACTIVATED', 'DEACTIVATED'],
      [{ id: 'REGISTERED', label: 'Qeydiyyatdan keçən', group: 'REGISTERED' }, ...activated, ...inGroup('DEACTIVATED', labelled(END_REASON_LABELS, END_REASONS))],
      (e) => [...(e.registered ? ['REGISTERED'] : []), ...joins(e), ...(e.stopped ? [reasonOf(e.stopped.p)] : [])],
    ),
    flow(
      'frequencyFlow',
      'Deaktiv olanlar — neçə dəfə istifadə edib',
      ['DEACTIVATED'],
      inGroup('DEACTIVATED', [...FREQUENCY_BUCKETS.map(({ id, label }) => ({ id, label })), UNKNOWN_BUCKET]),
      // The ended period's number = how many times the user had used the service (complete history only).
      (e, r) => (e.stopped ? [r.subscriptionPeriodCount === null ? 'UNKNOWN' : frequencyBucket(e.stopped.i + 1)] : []),
    ),
    // Premium (user, 09.12.2026): the users whose subscription is Aktiv or Balans yoxdur at the
    // month's end (= the panels' Aktiv + Balans yoxdur), split by how long they had been
    // registered — old users or newly registered ones.
    flow(
      'registrationTenureFlow',
      'Ay sonu Aktiv + Balans yoxdur — qeydiyyatdan bəri keçən müddət',
      ['OPEN_END'],
      inGroup('OPEN_END', withUnknown(REGISTRATION_TENURE_BUCKETS)),
      (_e, r, month) => (openAtMonthEnd(r, month) ? [registrationTenureOf(r, month)] : []),
    ),
    // The same split of the month-end active users only (sum = "Ay sonu aktiv"); the page's toggle.
    flow(
      'registrationTenureActiveFlow',
      'Ay sonu aktiv — qeydiyyatdan bəri keçən müddət',
      ['ACTIVE_END'],
      inGroup('ACTIVE_END', withUnknown(REGISTRATION_TENURE_BUCKETS)),
      (e, r, month) => (e.activeEnd ? [registrationTenureOf(r, month)] : []),
    ),
  ]
  return Object.fromEntries(charts.map((c) => [c.id, c]))
}

/** Does the row belong to the chart's category (drill-down predicate)? */
export function rowInCategory(chart, row, categoryId, mode) {
  if (!chart.base(row)) return false
  if (chart.overlapping) return chart.classifyAll(row, mode).includes(categoryId)
  return chart.classify(row, mode) === categoryId
}

/** Bucket counts of a chart over population rows (each bucket present, 0 when empty). */
export function countChart(chart, rows, mode) {
  const counts = Object.fromEntries(chart.categories.map((c) => [c.id, 0]))
  let total = 0
  for (const r of rows) {
    if (!chart.base(r)) continue
    total += 1
    const ids = chart.overlapping ? chart.classifyAll(r, mode) : [chart.classify(r, mode)]
    for (const id of ids) counts[id] = (counts[id] ?? 0) + 1
  }
  return { total, buckets: chart.categories.map((c) => ({ id: c.id, label: c.label, count: counts[c.id] })) }
}
