import { END_REASON_COLORS, FLOW_COLORS, LIFECYCLE_UNKNOWN_COLOR, ordinalColors } from '../../charts/palette'
import { DEMO_CONFIG } from '../../mock/config'
import { demoHistoryFrom } from '../../mock/generator'
import {
  ACCESS_STATUS_LABELS,
  BILLING_STATUS_LABELS,
  COMPLETED_DURATION_MODE_LABELS,
  END_REASON_LABELS,
  FLOW_GROUP_LABELS,
  LIFECYCLE_CHARTS,
  LIFECYCLE_TOTAL_CARD,
  lifecycleTextsOf,
  TENURE_MODE_LABELS,
} from '../../registry/lifecycleMetrics'
import { SERVICE_LABELS } from '../../registry/labels'
import { formatDisplayDate, formatDisplayDateTime } from '../../utils/dates'
import { formatNumber, formatSigned } from '../../utils/format'

/**
 * Pure helpers of the Abunəlik analitikası page (query, chart data, labels, export).
 * Kept out of the components so they can be unit-tested.
 */

/** Service tabs: Premium / İmtahan count users, Avtomobil / Vəsiqələr count subscriptions. */
export const LIFECYCLE_PAGE_SERVICES = ['PREMIUM', 'EXAM', 'VEHICLES', 'LICENSES']
const DEFAULT_LIFECYCLE_SERVICE = 'PREMIUM'
/** As-of range = the base's history: its first registration … its last day. */
export const LIFECYCLE_AS_OF_MIN = demoHistoryFrom(DEMO_CONFIG)
export const LIFECYCLE_AS_OF_MAX = DEMO_CONFIG.referenceDate

const DAY_MS = 86_400_000

/** A bucket is shown unless it is an empty "Naməlum". */
export const isShown = (b) => b.id !== 'UNKNOWN' || b.count > 0

/** Service query from the validated URL filters (defaults filled in). */
export function lifecycleQueryOf(filters) {
  return {
    dataset: filters.dataset,
    service: filters.service ?? DEFAULT_LIFECYCLE_SERVICE,
    asOf: filters.asOf ?? LIFECYCLE_AS_OF_MAX,
    population: filters.population ?? 'ALL',
  }
}


/** "12,3%" of a part (— when the base is 0). */
export function formatShare(count, total) {
  if (!total) return '—'
  return `${((count / total) * 100).toFixed(1).replace('.', ',')}%`
}

/** Duration in days → "2 il 3 ay 5 gün" (1 ay = 30 gün, 1 il = 365 gün — the registry's units). */
export function formatDuration(ms) {
  if (ms === null || ms === undefined) return '—'
  if (ms < DAY_MS) return '1 gündən az'
  let days = Math.floor(ms / DAY_MS)
  const years = Math.floor(days / 365)
  days -= years * 365
  const months = Math.floor(days / 30)
  days -= months * 30
  const parts = []
  if (years) parts.push(`${years} il`)
  if (months) parts.push(`${months} ay`)
  if (days) parts.push(`${days} gün`)
  return parts.join(' ')
}

/** ISO instant → display date-time; null → "—". */
export const formatInstant = (iso) => (iso ? formatDisplayDateTime(iso) : '—')

/** Whole days of a duration (export); null stays empty. */
const durationDays = (ms) => (ms === null || ms === undefined ? null : Math.floor(ms / DAY_MS))
/** Mode label of a chart (null for charts without modes); a month chart's mode is its month. */
export function modeLabelOf(chartId, mode) {
  if (chartId === 'tenure') return TENURE_MODE_LABELS[mode] ?? null
  if (chartId === 'completedDuration') return COMPLETED_DURATION_MODE_LABELS[mode] ?? null
  if (chartId === 'monthly' || LIFECYCLE_CHARTS[chartId]?.monthFlow) return mode ? monthLabel(mode) : null
  return null
}

const MONTH_NAMES = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun', 'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr']
const MONTH_SHORT = ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'İyn', 'İyl', 'Avq', 'Sen', 'Okt', 'Noy', 'Dek']

/** '2026-03' → 'Mart 2026' (also the tooltip / table heading of a month — no dates). */
export const monthLabel = (month) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`
/** '2026-03' → "Mar '26" (axis). */
export const monthShortLabel = (month) => `${MONTH_SHORT[Number(month.slice(5, 7)) - 1]} '${month.slice(2, 4)}`

/** Active users at a month's end (main chart: tooltip, table, chip). */
const ACTIVE_END = { id: 'ACTIVE_END', name: 'Ay sonu aktiv', color: '#475569' }

const count = (name, value, extra) => ({ name, value: formatNumber(value), ...extra })

/**
 * Data of a month-by-month chart:
 * - months / categories (axis labels) / titles (month names: tooltip, table, month picker)
 * - groups: [{ id, label, series }] — one column per group in a month, its series stacked
 * - series (flat, drawn), chips (listable per month = series + extras), tooltip(i), table
 * - drillOf(id, i) = the drill-down of chip `id` in month i
 * `notes` (optional) = a muted line under a month's tooltip title (e.g. the month is not over).
 * `footer(i)` (optional) = extra tooltip rows after the groups; a row's `columns` ([name, value][])
 * are its table columns (default: one column, name / value).
 */
function monthlyChart({ months, groups, extras = [], footer, notes, drillOf }) {
  const series = groups.flatMap((g) => g.series.map((s) => ({ ...s, group: g.id })))
  const sum = (g, i) => g.series.reduce((n, s) => n + s.data[i], 0)
  const single = (g) => g.series.length === 1 && g.series[0].name === g.label
  /** A group = its total, then its parts indented; a one-part group named like its part = one row. */
  const groupRows = (i) =>
    groups.flatMap((g) =>
      single(g)
        ? [count(g.label, g.series[0].data[i], { color: g.series[0].color, strong: true })]
        : [count(g.label, sum(g, i), { strong: true }), ...g.series.map((s) => count(s.name, s.data[i], { color: s.color, indent: true }))],
    )
  const footerOf = (i) => (footer ? footer(i) : [])
  const footerCols = (i) => footerOf(i).flatMap((r) => r.columns ?? [[r.name, r.value]])
  const cols = groups.flatMap((g) => (single(g) ? [[g.label, (i) => g.series[0].data[i]]] : [[g.label, (i) => sum(g, i)], ...g.series.map((s) => [`${g.label}: ${s.name}`, (i) => s.data[i]])]))
  return {
    months,
    categories: months.map(monthShortLabel),
    titles: months.map(monthLabel),
    notes,
    stacked: true,
    groups,
    series,
    chips: [...series, ...extras],
    drillOf,
    tooltip: (i) => [...groupRows(i), ...footerOf(i).map((r, n) => ({ name: r.name, value: r.value, color: r.color, strong: true, divider: n === 0 }))],
    table: {
      columns: ['Ay', ...cols.map((c) => c[0]), ...footerCols(0).map((c) => c[0])],
      rows: months.map((m, i) => [monthLabel(m), ...cols.map((c) => formatNumber(c[1](i))), ...footerCols(i).map((c) => c[1])]),
    },
  }
}

/** Ramp of a chart's ordered buckets: deactivation → red-orange, (re)activation → blue. */
const FLOW_RAMP = { frequencyFlow: 'orange' }
const fixedColor = (id) => FLOW_COLORS[id] ?? END_REASON_COLORS[id]

/** Colors of one group's categories: fixed ones (statuses, reasons) or the chart's ramp; unknown neutral. */
function flowColors(chartId, ids) {
  if (!FLOW_RAMP[chartId]) return ids.map((id) => fixedColor(id) ?? LIFECYCLE_UNKNOWN_COLOR)
  const ramp = ordinalColors(ids.filter((id) => id !== 'UNKNOWN').length, FLOW_RAMP[chartId])
  let n = 0
  return ids.map((id) => (id === 'UNKNOWN' ? LIFECYCLE_UNKNOWN_COLOR : ramp[n++]))
}

/** Charts whose tooltip / table end with the active users at the month's end. */
const WITH_ACTIVE_END = ['monthlyFlow']

/**
 * A month-flow chart (getChartTrend): per month one column per group (Qeydiyyatdan keçən /
 * Aktiv olan / Deaktiv olan), its categories stacked; the tooltip lists that month of this chart
 * only. Empty "Naməlum" / "Digər" (all months 0) are left out.
 */
export function chartTrendData(chartId, months, texts = lifecycleTextsOf('PREMIUM')) {
  const chart = LIFECYCLE_CHARTS[chartId]
  const countOf = (m, id) => m.buckets.find((b) => b.id === id)?.count ?? 0
  const shown = chart.categories.filter((c) => !['UNKNOWN', 'OTHER'].includes(c.id) || months.some((m) => countOf(m, c.id) > 0))
  const groups = chart.groups.map((g) => {
    const cats = shown.filter((c) => c.group === g)
    const colors = flowColors(chartId, cats.map((c) => c.id))
    return {
      id: g,
      label: texts.groups[g] ?? FLOW_GROUP_LABELS[g],
      series: cats.map((c, n) => ({ id: c.id, name: texts.categories[c.id] ?? c.label, color: colors[n], data: months.map((m) => countOf(m, c.id)) })),
    }
  })
  const ids = months.map((m) => m.month)
  const withActive = WITH_ACTIVE_END.includes(chartId)
  return monthlyChart({
    months: ids,
    groups,
    notes: months.map((m) => (m.partial ? 'Ay hələ bitməyib — vəziyyət tarixinədək' : null)),
    extras: withActive ? [{ ...ACTIVE_END, data: months.map((m) => m.activeEnd) }] : [],
    footer: withActive
      ? (i) => [
          {
            color: ACTIVE_END.color,
            name: ACTIVE_END.name,
            value: `${formatNumber(months[i].activeEnd)} (${formatSigned(months[i].activeEnd - months[i].activeStart)})`,
            columns: [
              [ACTIVE_END.name, formatNumber(months[i].activeEnd)],
              ['Aktivlərdə dəyişmə', formatSigned(months[i].activeEnd - months[i].activeStart)],
            ],
          },
        ]
      : undefined,
    drillOf: (id, i) => (id === 'ACTIVE_END' ? { chartId: 'monthly', categoryId: 'ACTIVE_END', mode: ids[i] } : { chartId, categoryId: id, mode: ids[i] }),
  })
}

/**
 * Drill-down target: a card (`cardId`) or a chart category (`chartId` + `categoryId` + `mode`).
 * Title = "Card label" or "Chart title — [group:] category".
 */
export function drillTitleOf(drill) {
  const texts = lifecycleTextsOf(drill.query?.service)
  if (drill.cardId) return drill.cardId === LIFECYCLE_TOTAL_CARD.id ? texts.total.label : (texts.cards[drill.cardId]?.label ?? drill.cardId)
  const chart = LIFECYCLE_CHARTS[drill.chartId]
  const category = chart?.categories.find((c) => c.id === drill.categoryId)
  const categoryLabel = texts.categories[drill.categoryId] ?? category?.label ?? drill.categoryId
  const groupLabel = category?.group ? (texts.groups[category.group] ?? FLOW_GROUP_LABELS[category.group]) : null
  const group = groupLabel && chart.groups.length > 1 && groupLabel !== categoryLabel ? `${groupLabel}: ` : ''
  return `${texts.chartTitles[drill.chartId] ?? chart?.title ?? drill.chartId} — ${group}${categoryLabel}`
}

/**
 * How a card relates to the others (the six cards overlap — they do not add up to the total):
 * three of them split the total, ever-used = active + former, the other two are subgroups.
 */
export function cardRelationOf(cardId, cards, total, texts = lifecycleTextsOf('PREMIUM')) {
  const v = (id) => cards[id]?.value
  const share = (id, base) => `${formatShare(v(id), base)}`
  const former = texts.segments.FORMER.charAt(0).toLocaleLowerCase('az') + texts.segments.FORMER.slice(1)
  switch (cardId) {
    case 'active':
    case 'former':
    case 'neverSubscribed':
      return v(cardId) === null || v(cardId) === undefined ? null : `${texts.total.label}in ${share(cardId, total)}-i`
    case 'everUsed':
      return `= ${formatNumber(v('active'))} hazırda aktiv + ${formatNumber(v('former'))} ${former}`
    case 'singlePeriodInactive':
      return `${formatNumber(v('former'))} "${former}" içindən · ${share(cardId, v('former'))}`
    case 'returningActive':
      return `${formatNumber(v('active'))} "hazırda aktiv" içindən · ${share(cardId, v('active'))}`
    default:
      return null
  }
}

/** Service filter of a drill-down (passed to getLifecycleUsers). */
export function drillParams(drill) {
  if (drill.cardId) return { cardId: drill.cardId }
  return { chartId: drill.chartId, categoryId: drill.categoryId, ...(drill.mode ? { mode: drill.mode } : {}) }
}

export const endReasonText = (r) => (r ? (END_REASON_LABELS[r] ?? r) : '—')
export const countOrDash = (v) => (v === null || v === undefined ? '—' : String(v))

/**
 * Excel columns of the drill-down export (full phone — product decision 04.12.2026). Car /
 * license rows are subscriptions: their ID and plate / document come first, and "Əlavə olunub"
 * is the subscription's creation.
 */
export function lifecycleExportColumns(service) {
  const texts = lifecycleTextsOf(service)
  const subscription =
    texts.unit === 'SUBSCRIPTION'
      ? [
          { header: 'Abunəlik ID', width: 12, value: (r) => r.subscriptionId },
          { header: 'Abunəlik', width: 26, value: (r) => r.subscriptionDisplay },
        ]
      : []
  return [
    ...subscription,
    { header: 'User ID', width: 12, value: (r) => r.userId },
    { header: 'Mobil', width: 16, value: (r) => r.phone },
    { header: texts.created, width: 20, value: (r) => formatInstant(r.registeredAt) },
    { header: 'Seqment', width: 26, value: (r) => texts.segments[r.lifecycleSegment] },
    ...EXPORT_TAIL,
  ]
}

const EXPORT_TAIL = [
  { header: 'Çıxış statusu', width: 14, value: (r) => ACCESS_STATUS_LABELS[r.accessStatus] },
  { header: 'Ödəniş statusu', width: 20, value: (r) => BILLING_STATUS_LABELS[r.billingStatus] ?? r.billingStatus },
  { header: 'Dövr sayı', width: 10, value: (r) => r.subscriptionPeriodCount },
  { header: 'İlk aktivləşmə', width: 20, value: (r) => formatInstant(r.firstActivatedAt) },
  { header: 'Son aktivləşmə', width: 20, value: (r) => formatInstant(r.lastActivatedAt) },
  { header: 'Son dayanma', width: 20, value: (r) => formatInstant(r.lastDeactivatedAt) },
  { header: 'Son dayanmanın səbəbi', width: 26, value: (r) => (r.lastDeactivationReason ? END_REASON_LABELS[r.lastDeactivationReason] : '') },
  { header: 'Cari dövr (gün)', width: 12, value: (r) => durationDays(r.currentActiveDurationMs) },
  { header: 'Ümumi aktiv müddət (gün)', width: 12, value: (r) => durationDays(r.totalActiveDurationMs) },
  { header: 'Son bitmiş dövr (gün)', width: 12, value: (r) => durationDays(r.lastCompletedPeriodDurationMs) },
  { header: 'Dayanmadan bəri (gün)', width: 12, value: (r) => durationDays(r.timeSinceStopMs) },
  { header: 'Uğurlu ödəniş sayı', width: 10, value: (r) => r.successfulChargeCount },
  { header: 'Qayıdış təsdiqlənib', width: 10, value: (r) => (r.hasConfirmedReactivation ? 'Bəli' : 'Xeyr') },
]

/** Premium / İmtahan export columns. */
export const LIFECYCLE_EXPORT_COLUMNS = lifecycleExportColumns('PREMIUM')

/** Info sheet of the drill-down export. */
export function lifecycleExportInfo({ query, drill, search, rowCount, exportedAt }) {
  const mode = drill.mode ? modeLabelOf(drill.chartId, drill.mode) : null
  return [
    ['Hesabat', `Abunəlik analitikası — ${drillTitleOf(drill)}`],
    ['Mənbə', `SMSRadar istifadəçi bazası (bütün panellərlə eyni; tarixçə ${formatDisplayDate(LIFECYCLE_AS_OF_MIN)} – ${formatDisplayDate(LIFECYCLE_AS_OF_MAX)})`],
    ['Xidmət', SERVICE_LABELS[query.service]],
    ['Vəziyyət tarixi', `${formatDisplayDate(query.asOf)} (günün sonu, Bakı vaxtı)`],
    ['Populyasiya', lifecycleTextsOf(query.service).populations[query.population]],
    ...(mode ? [['Hesablama rejimi', mode]] : []),
    ['Axtarış', search ? 'Tətbiq edilib' : 'Yoxdur'],
    ['Sətir sayı', String(rowCount)],
    ['Export vaxtı', formatDisplayDateTime(exportedAt)],
    ['Qeyd', 'Telefon nömrələri tam göstərilir. Məbləğ və maliyyə məlumatı yoxdur.'],
  ]
}

/** smsradar-abunelik-analitikasi_PREMIUM_2026-12-03_active.xlsx */
export function lifecycleExportFileName(query, drill) {
  const part = drill.cardId ?? [drill.chartId, drill.categoryId, drill.mode].filter(Boolean).join('-')
  return `smsradar-abunelik-analitikasi_${query.service}_${query.asOf}_${part}.xlsx`
}
