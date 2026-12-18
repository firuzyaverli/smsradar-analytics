import { getMetric, isMetricAvailable } from '../../registry/metrics'
import { aggregateFlow, aggregateSnapshot } from '../../utils/aggregation'
import { DEMO_REFERENCE_DATE, DEMO_START_DATE } from '../../utils/datePresets'
import { formatDisplayDate, formatDisplayRange } from '../../utils/dates'
import { serializeFilters } from '../../utils/urlFilters'

/**
 * Dashboard stat cards (spec §10): 13 cards, no growth / percentages / amounts.
 * SNAPSHOT → last day of the interval (no fallback); FLOW → interval sum (never a partial sum).
 */

export const NOTE_NOT_IN_DATASET = 'Bu dataset üzrə mövcud deyil'
export const NOTE_NO_DATA_ON_DAY = (date) => `${formatDisplayDate(date)} üzrə məlumat yoxdur`
export const NOTE_PARTIAL = 'Bəzi günlər üzrə məlumat yoxdur'

export const NOTE_DATA_FROM = (date) => `Başlanğıc tarixi ən tez ${formatDisplayDate(date)} ola bilər — məlumat həmin gündən başlayır`

const firstDayOf = (rows) => rows.reduce((min, r) => (r.date < min ? r.date : min), rows[0].date)

function seriesOf(rows, key) {
  return rows.filter((r) => r.metricKey === key).map((r) => ({ date: r.date, value: r.value }))
}

export function metricValue(rows, key, label, dataset, range) {
  const metric = getMetric(key)
  if (!metric || !isMetricAvailable(key, dataset)) {
    return { label, value: null, availability: 'UNAVAILABLE', note: NOTE_NOT_IN_DATASET }
  }
  if (metric.type === 'SNAPSHOT') {
    const r = aggregateSnapshot(seriesOf(rows, key), range.from, range.to)
    return { label, value: r.value, availability: r.availability, ...(r.value === null ? { note: NOTE_NO_DATA_ON_DAY(range.to) } : {}) }
  }
  const r = aggregateFlow(seriesOf(rows, key), range.from, range.to)
  if (r.availability === 'PARTIAL') {
    // never a partial sum; when the range starts before the data, say from which day a sum is possible
    const first = firstDayOf(rows)
    return { label, value: null, availability: 'PARTIAL', note: first > range.from ? NOTE_DATA_FROM(first) : NOTE_PARTIAL }
  }
  return { label, value: r.value, availability: r.availability, ...(r.value === null ? { note: 'Məlumat yoxdur' } : {}) }
}

function detailLink(pathname, dataset, range, extra) {
  // The default range (the whole base up to today) is not written into the link: the page opens
  // on its own default = today, the live moment — a link kept from yesterday never pins yesterday.
  const isDefault = dataset === 'demo' && range.from === DEMO_START_DATE && range.to === DEMO_REFERENCE_DATE
  const dates = isDefault ? {} : { from: range.from, to: range.to }
  return { pathname, search: `?${serializeFilters({ dataset, ...dates, ...extra }).toString()}` }
}

const SERVICE_CARDS = [
  { id: 'vehicles', prefix: 'vehicles', service: 'VEHICLES', title: 'Avtomobillər' },
  { id: 'licenses', prefix: 'licenses', service: 'LICENSES', title: 'Vəsiqələr' },
  { id: 'premium', prefix: 'premium', service: 'PREMIUM', title: 'Premium' },
  { id: 'exam', prefix: 'exam', service: 'EXAM', title: 'İmtahan' },
]

/**
 * A service card's rows under Ümumi: Aktiv, Balans yoxdur (Gözləmədə too) and — except Avtomobillər —
 * Deaktiv. A deactivated vehicle is deleted from the DB, so Avtomobillər: Ümumi = Aktiv + Balans yoxdur;
 * the others: Ümumi = Aktiv + Balans yoxdur + Deaktiv.
 */
export const servicePartsOf = (prefix) => [
  [`${prefix}_active`, 'Aktiv abunəliklər'],
  [`${prefix}_no_balance`, 'Balans yoxdur'],
  // the deleted ones, named as the service names them (user, 14.12.2026): Vəsiqələr Silinən, Premium / İmtahan Deaktiv
  ...(prefix === 'vehicles' ? [] : [[`${prefix}_inactive`, prefix === 'licenses' ? 'Silinən' : 'Deaktiv abunəliklər']]),
]

/**
 * Avtomobillər "Silinən" (user, 12.12.2026): every vehicle deleted (deactivated) so far — shown
 * on the card, NOT part of Ümumi (Ümumi = Aktiv + Balans yoxdur, what is in the base now).
 */
export const VEHICLES_DELETED = ['vehicles_inactive', 'Silinən']
export const VEHICLES_DELETED_NOTE = 'Ümumi-yə daxil deyil'
/** Vəsiqələr "Silinən" is part of Ümumi (Aktiv + Balans yoxdur + Silinən) — said on the card too (bug 3, 18.12.2026). */
export const LICENSES_DELETED_NOTE = 'Ümumi-yə daxildir'
const withNote = (key, value) => (key === 'licenses_inactive' ? { ...value, note: value.note ?? LICENSES_DELETED_NOTE } : value)
/**
 * Loto (bug 1, 18.12.2026): the demo base has payments only from DEMO_START_DATE (the users of
 * 2024–2025 have no payment history), so its chances are the Premium payments since then — said on the card.
 */
export const LOTTERY_DEMO_NOTE = `${formatDisplayDate(DEMO_START_DATE)}-dan bəri Premium ödənişləri (demo ödəniş tarixçəsi bu gündən başlayır)`

const vehiclesDeleted = (v) => {
  const d = v(...VEHICLES_DELETED)
  return { ...d, note: d.note ?? VEHICLES_DELETED_NOTE }
}

const withLotteryNote = (value, dataset) => (dataset === 'demo' && !value.note ? { ...value, note: LOTTERY_DEMO_NOTE } : value)

export function buildStatCards(rows, dataset, range, moment = null) {
  // live: today's cards are as of the current minute (moment = `DD.MM.YYYY HH:mm`)
  const snapshotPeriod = `${moment ?? formatDisplayDate(range.to)} vəziyyəti`
  const flowPeriod = formatDisplayRange(range.from, range.to)
  const v = (key, label) => metricValue(rows, key, label, dataset, range)

  const serviceCards = SERVICE_CARDS.map((c) => ({
    id: c.id,
    title: c.title,
    kind: 'SNAPSHOT',
    period: snapshotPeriod,
    values: [...servicePartsOf(c.prefix).map(([key, label]) => withNote(key, v(key, label))), ...(c.prefix === 'vehicles' ? [vehiclesDeleted(v)] : []), v(`${c.prefix}_total`, 'Ümumi abunəliklər')],
    link: detailLink('/analytics/subscriptions', dataset, range, { service: c.service }),
  }))

  const single = (id, key, kind, link) => {
    const title = getMetric(key)?.label ?? key
    return {
      id,
      title,
      kind,
      period: kind === 'SNAPSHOT' ? snapshotPeriod : flowPeriod,
      values: [v(key, title)],
      ...(link ? { link } : {}),
    }
  }

  // Order (user request 09.12.2026): Ümumi istifadəçilər, Avtomobillər, Vəsiqələr, Premium, İmtahan, then the rest.
  return [
    {
      // Users are of two types (user decision 09.12.2026): Aktiv and Silinmiş (account deleted); Ümumi = both.
      id: 'users_total',
      title: getMetric('users_total').label,
      kind: 'SNAPSHOT',
      period: snapshotPeriod,
      values: [v('users_active', 'Aktiv istifadəçilər'), v('users_inactive', 'Silinmiş istifadəçilər'), v('users_total', 'Ümumi istifadəçilər')],
      // İstifadəçilər filters by its own Qeydiyyat tarixi (regFrom/regTo), not the header range.
      link: { pathname: '/analytics/users', search: `?${serializeFilters({ dataset, regTo: range.to }).toString()}` },
    },
    ...serviceCards,
    {
      // Kart müştəriləri: Ümumi = ever added a card; Aktiv = a card on now; Silinmiş = removed it since.
      id: 'card_customers',
      title: getMetric('card_customers_total').label,
      kind: 'SNAPSHOT',
      period: snapshotPeriod,
      values: [v('card_customers_active', 'Aktiv kart'), v('card_customers_deleted', 'Kartı silinmiş'), v('card_customers_total', 'Ümumi')],
      // Ümumi statistika: everyone who added a card by the last day (= Ümumi; the Kart filter splits it)
      link: { pathname: '/analytics/users', search: `?${serializeFilters({ dataset, card: 'ADDED', regTo: range.to }).toString()}` },
    },
    // Ümumi statistika: users with a chance by the last day; the list's "Loto şansları" sum = the card
    // Loto (user, 14.12.2026): the card counts chances, its list users — both are on the card
    {
      ...single('lottery', 'lottery_chances_total', 'SNAPSHOT', { pathname: '/analytics/users', search: `?${serializeFilters({ dataset, lottery: 'WITH', regTo: range.to }).toString()}` }),
      values: [{ ...v('lottery_users_total', 'Şansı olan istifadəçilər'), note: 'siyahı bu istifadəçiləri açır' }, withLotteryNote(v('lottery_chances_total', getMetric('lottery_chances_total').label), dataset)],
    },
    // single('premium_exam', 'premium_exam_active_users', 'SNAPSHOT'),
    {
      // One-time paid reports (not a subscription): the interval's payment attempts.
      id: 'auto_report',
      title: 'Avto hesabat',
      kind: 'FLOW',
      period: flowPeriod,
      values: [v('auto_report_successful', 'Uğurlu'), v('auto_report_failed', 'Uğursuz'), v('auto_report_attempts', 'Cəmi cəhd')],
      // Abunəlik analitikası → Avto hesabat at the interval's last day (months and days up to it).
      link: { pathname: '/analytics/subscription-analytics', search: `?${serializeFilters({ dataset, service: 'AUTO_REPORT', asOf: range.to }).toString()}` },
    },
    single('new_users', 'new_users', 'FLOW', { pathname: '/analytics/users', search: `?${serializeFilters({ dataset, regFrom: range.from, regTo: range.to }).toString()}` }),
    single('vehicle_additions', 'vehicle_additions', 'FLOW', detailLink('/analytics/vehicles', dataset, range, {})),
    // each opens its own event list (Abunəlik hadisələri) whose count equals the card
    single('activated', 'activated_subscriptions', 'FLOW', detailLink('/analytics/events', dataset, range, { eventGroup: 'activation' })),
    single('deactivated', 'deactivated_subscriptions', 'FLOW', detailLink('/analytics/events', dataset, range, { eventGroup: 'deactivation' })),
  ]
}
