import { getMetric, isMetricAvailable } from '../../registry/metrics'
import { aggregateFlow, aggregateSnapshot } from '../../utils/aggregation'
import { toFieldFor } from '../../utils/datePresets'
import { formatDisplayDate, formatDisplayRange } from '../../utils/dates'
import { serializeFilters } from '../../utils/urlFilters'

/**
 * Dashboard stat cards (spec §10): 13 cards, no growth / percentages / amounts.
 * SNAPSHOT → last day of the interval (no fallback); FLOW → interval sum (never a partial sum).
 */

export const NOTE_NOT_IN_DATASET = 'Bu dataset üzrə mövcud deyil'
export const NOTE_NO_DATA_ON_DAY = (date) => `${formatDisplayDate(date)} üzrə məlumat yoxdur`
export const NOTE_PARTIAL = 'Bəzi günlər üzrə məlumat yoxdur'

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
  if (r.availability === 'PARTIAL') return { label, value: null, availability: 'PARTIAL', note: NOTE_PARTIAL }
  return { label, value: r.value, availability: r.availability, ...(r.value === null ? { note: 'Məlumat yoxdur' } : {}) }
}

function detailLink(pathname, dataset, range, extra) {
  return { pathname, search: `?${serializeFilters({ dataset, from: range.from, to: toFieldFor(range.to), ...extra }).toString()}` }
}

const SERVICE_CARDS = [
  { id: 'vehicles', prefix: 'vehicles', service: 'VEHICLES', title: 'Avtomobillər' },
  { id: 'premium', prefix: 'premium', service: 'PREMIUM', title: 'Premium' },
  { id: 'exam', prefix: 'exam', service: 'EXAM', title: 'İmtahan' },
  { id: 'licenses', prefix: 'licenses', service: 'LICENSES', title: 'Vəsiqələr' },
]

export function buildStatCards(rows, dataset, range) {
  const snapshotPeriod = `${formatDisplayDate(range.to)} vəziyyəti`
  const flowPeriod = formatDisplayRange(range.from, range.to)
  const v = (key, label) => metricValue(rows, key, label, dataset, range)

  const serviceCards = SERVICE_CARDS.map((c) => ({
    id: c.id,
    title: c.title,
    kind: 'SNAPSHOT',
    period: snapshotPeriod,
    values: [
      v(`${c.prefix}_active`, 'Aktiv abunəliklər'),
      v(`${c.prefix}_inactive`, 'Deaktiv abunəliklər'),
      v(`${c.prefix}_total`, 'Ümumi abunəliklər'),
    ],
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

  return [
    ...serviceCards,
    single('card_customers', 'card_customers_total', 'SNAPSHOT'),
    single('lottery', 'lottery_chances_total', 'SNAPSHOT'),
    single('premium_exam', 'premium_exam_active_users', 'SNAPSHOT'),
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
    // İstifadəçilər filters by its own Qeydiyyat tarixi (regFrom/regTo), not the header range.
    single('users_total', 'users_total', 'SNAPSHOT', { pathname: '/analytics/users', search: `?${serializeFilters({ dataset, regTo: toFieldFor(range.to) }).toString()}` }),
    single('new_users', 'new_users', 'FLOW', { pathname: '/analytics/users', search: `?${serializeFilters({ dataset, regFrom: range.from, regTo: toFieldFor(range.to) }).toString()}` }),
    single('vehicle_additions', 'vehicle_additions', 'FLOW', detailLink('/analytics/vehicles', dataset, range, {})),
    single(
      'activated',
      'activated_subscriptions',
      'FLOW',
      detailLink('/analytics/subscriptions', dataset, range, {}),
    ),
    single(
      'deactivated',
      'deactivated_subscriptions',
      'FLOW',
      detailLink('/analytics/subscriptions', dataset, range, {}),
    ),
  ]
}
