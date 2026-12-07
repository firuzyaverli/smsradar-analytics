import {
  COMPLETED_DURATION_BUCKETS,
  cumulativeIndicatorsOf,
  durationBucket,
  RECENCY_BUCKETS,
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
  ACTIVE: 'Hazırda aktiv',
  FORMER: 'Əvvəllər istifadə edib',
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
  { id: 'active', label: 'Hazırda aktiv istifadəçilər', description: 'Vəziyyət tarixinin sonunda xidmətə çıxışı olanlar.', predicate: isActive },
  { id: 'everUsed', label: 'Ən azı bir dəfə istifadə edənlər', description: 'Xidmətdən ən azı bir dəfə istifadə edənlər — hazırda aktiv olsun və ya olmasın.', predicate: (r) => r.observedPeriodCount > 0 },
  { id: 'former', label: 'Əvvəllər istifadə edib, hazırda aktiv deyil', description: 'Keçmişdə aktiv olub, vəziyyət tarixində aktiv olmayanlar.', predicate: isFormer },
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

/** Card by id (the six cards + the total card). */
export const lifecycleCardById = (id) => (id === LIFECYCLE_TOTAL_CARD.id ? LIFECYCLE_TOTAL_CARD : LIFECYCLE_CARDS.find((c) => c.id === id))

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
  segments: SEGMENT_LABELS,
  segmentNotes: {
    ACTIVE: 'vəziyyət tarixində xidmətə çıxışı var',
    FORMER: 'əvvəl istifadə edib, indi aktiv deyil',
    NEVER_SUBSCRIBED: 'xidmətə heç vaxt qoşulmayıb',
    UNKNOWN: 'tarixçə natamam olduğu üçün müəyyən edilmir',
  },
  populations: POPULATION_LABELS,
  /** Month-flow group / category labels and chart titles that differ from the registry's. */
  groups: {},
  categories: {},
  chartTitles: {},
  created: 'Qeydiyyat',
}

const SUBSCRIPTION_TEXTS = {
  unit: 'SUBSCRIPTION',
  noun: 'abunəlik',
  total: { label: 'Ümumi abunəliklər', description: 'Seçilmiş populyasiyada vəziyyət tarixinədək əlavə olunmuş bütün abunəliklər (silinənlər daxil).' },
  cards: {
    active: { label: 'Hazırda aktiv abunəliklər', description: 'Vəziyyət tarixinin sonunda Aktiv olan abunəliklər (pul çıxıb).' },
    everUsed: { label: 'Ən azı bir dəfə aktiv olmuş abunəliklər', description: 'Ən azı bir dəfə Aktiv olub — hazırda aktiv olsun və ya olmasın.' },
    former: { label: 'Əvvəllər aktiv olub, hazırda aktiv deyil', description: 'Keçmişdə Aktiv olub, vəziyyət tarixində aktiv olmayan abunəliklər.' },
    neverSubscribed: { label: 'Heç vaxt aktiv olmayan abunəliklər', description: 'Əlavə olunub, amma heç vaxt Aktiv olmayıb (pul çıxmayıb).' },
    singlePeriodInactive: { label: 'Bir dəfə aktiv olub, bərpa olunmayıb', description: 'Yalnız bir dəfə Aktiv olub, sonra dayanıb və yenidən aktivləşməyib.' },
    returningActive: { label: 'Yenidən aktivləşən abunəliklər', description: 'Əvvəl dayanıb, sonra yenidən Aktiv olub (istifadəçi və ya call center) və hazırda aktivdir.' },
  },
  segments: { ACTIVE: 'Hazırda aktiv', FORMER: 'Əvvəllər aktiv olub', NEVER_SUBSCRIBED: 'Heç vaxt aktiv olmayıb', UNKNOWN: 'Naməlum' },
  segmentNotes: {
    ACTIVE: 'vəziyyət tarixində Aktivdir',
    FORMER: 'əvvəl Aktiv olub, indi deyil',
    NEVER_SUBSCRIBED: 'əlavə olunub, heç vaxt Aktiv olmayıb',
    UNKNOWN: 'tarixçə natamam olduğu üçün müəyyən edilmir',
  },
  populations: { ALL: 'Bütün abunəliklər', EVER_PAID: 'Ən azı bir dəfə ödənilənlər' },
  groups: { REGISTERED: 'Yeni əlavə olunan' },
  categories: { REGISTERED: 'Yeni əlavə olunan', NEW: 'İlk dəfə aktiv olan', RETURNING: 'Yenidən aktivləşən' },
  chartTitles: { frequencyFlow: 'Deaktiv olanlar — neçə dəfə aktiv olub' },
  created: 'Əlavə olunub',
}

/** Labels of the page for a service (its counting unit). */
export const lifecycleTextsOf = (service) => (LIFECYCLE_UNITS[service] === 'SUBSCRIPTION' ? SUBSCRIPTION_TEXTS : USER_TEXTS)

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
 * What a user did in the month — each user at most once per category, so that
 * active at the end − active at the start = activated − stopped, exactly (periods are clipped at
 * the as-of cutoff, so the current month runs up to the as-of date):
 * - registered: registered in the month;
 * - first: the first-ever period started in it (complete history only) → "Yeni";
 *   returned: otherwise the last later period that started in it ({ p, i }) → "Qayıdan";
 * - stopped: the last period that ended in it ({ p, i });
 * - a user who both activated and stopped in the month keeps only the event matching the month's
 *   net change: inactive → active keeps the activation, active → inactive keeps the stop; when the
 *   state is the same at both ends (joined and left, or left and came back) both are kept;
 * - activeStart / activeEnd: active at the month's first / last instant.
 */
export function monthEventsOf(row, month) {
  const { startMs, endMs } = monthBoundsMs(month)
  const inMonth = (ms) => ms !== null && ms >= startMs && ms < endMs
  let first = null
  let returned = null
  let stopped = null
  row.periods.forEach((p, i) => {
    if (inMonth(p.startMs)) {
      if (i === 0 && row.firstActivatedAt !== null) first = p
      else if (i > 0) returned = { p, i }
    }
    if (inMonth(p.endMs)) stopped = { p, i }
  })
  if (first) returned = null
  const activeStart = activeAt(row, startMs - 1)
  const activeEnd = activeAt(row, endMs - 1)
  if ((first || returned) && stopped) {
    if (!activeStart && activeEnd) stopped = null
    else if (activeStart && !activeEnd) first = returned = null
  }
  return { registered: inMonth(Date.parse(row.registeredAt)), first, returned, stopped, activeStart, activeEnd }
}

/**
 * The month's movement categories of a user (API getMonthlyMovement; same events as the main
 * chart): REGISTERED, ACTIVATED (= NEW or RETURNING), NEW, RETURNING, STOPPED, ACTIVE_END.
 * The current month's ACTIVE_END equals "Hazırda aktiv".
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
export const FLOW_GROUP_LABELS = { REGISTERED: 'Qeydiyyatdan keçən', ACTIVATED: 'Aktiv olan', DEACTIVATED: 'Deaktiv olan' }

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
    categories: labelled(SEGMENT_LABELS, ['ACTIVE', 'FORMER', 'NEVER_SUBSCRIBED', 'UNKNOWN']),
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
    classifyAll: (r, month) => classify(monthEventsOf(r, month), r),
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
