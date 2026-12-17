import { ordinalColors, SERIES_COLORS } from '../../charts/palette'
import {
  ALL_ATTEMPTS,
  ALL_ATTEMPTS_LABEL,
  AUTO_REPORT_CATEGORIES,
  AUTO_REPORT_CHARTS,
  AUTO_REPORT_GROUP_LABELS,
  AUTO_REPORT_GROUPS,
  AUTO_REPORT_TITLE,
  autoReportCardById,
  autoReportCategoryLabel,
} from '../../registry/autoReportMetrics'
import { AUTO_REPORT_PACKAGE_LABELS, AUTO_REPORT_STATUS_LABELS } from '../../registry/labels'
import { asOfExportText, formatDisplayDate, formatDisplayDateTime } from '../../utils/dates'
import { formatNumber } from '../../utils/format'
import { LIFECYCLE_AS_OF_MAX, LIFECYCLE_AS_OF_MIN, monthLabel, monthlyChart } from './model'

/**
 * Pure helpers of the Avto hesabat tab (chart data, drill titles, export). A report is a one-time
 * paid check of a car's history — the tab counts payment attempts (Uğurlu / Uğursuz), not users'
 * subscription periods.
 */

/**
 * Colors: Uğurlu = blue ramp, Uğursuz = orange ramp (as Aktiv olan / Deaktiv olan on the other
 * tabs), light = 3 AZN, dark = 6 AZN. Validated ordinal ramps (palette.js); every category is
 * also named in the legend, the chips and the table.
 */
const GROUP_RAMP = { SUCCESS: 'blue', FAILED: 'orange' }
const ALL_COLOR = '#475569'

const sumOf = (counts, ids) => ids.reduce((n, id) => n + (counts[id] ?? 0), 0)
const categoriesOf = (group) => AUTO_REPORT_CATEGORIES.filter((c) => c.group === group)

/**
 * Month-by-month or day-by-day chart data: per period one column per status (Uğurlu / Uğursuz),
 * its packages stacked; the tooltip and the table end with "Cəmi cəhd". `periods` = [{ id, counts,
 * partial? }]; `kind` = 'monthly' | 'daily' (the chart id of the drill-down).
 */
export function autoReportChartData(kind, periods) {
  const ids = periods.map((p) => p.id)
  const groups = AUTO_REPORT_GROUPS.map((g) => {
    const cats = categoriesOf(g)
    const colors = ordinalColors(cats.length, GROUP_RAMP[g])
    return { id: g, label: AUTO_REPORT_GROUP_LABELS[g], series: cats.map((c, n) => ({ id: c.id, name: `${AUTO_REPORT_GROUP_LABELS[g]} ${c.label}`, color: colors[n], data: periods.map((p) => p.counts[c.id] ?? 0) })) }
  })
  const totals = periods.map((p) => sumOf(p.counts, AUTO_REPORT_CATEGORIES.map((c) => c.id)))
  const daily = kind === 'daily'
  return monthlyChart({
    months: ids,
    ...(daily ? { categories: ids.map((d) => String(Number(d.slice(8, 10)))), titles: ids.map(formatDisplayDate), periodHeader: 'Gün' } : {}),
    groups,
    notes: periods.map((p) => (p.partial ? 'Ay hələ bitməyib — vəziyyət tarixinədək' : null)),
    // Chips: each package of a status, then the status totals and every attempt.
    extras: [
      ...AUTO_REPORT_GROUPS.map((g) => ({
        id: g,
        name: `${AUTO_REPORT_GROUP_LABELS[g]} (cəmi)`,
        color: g === 'SUCCESS' ? SERIES_COLORS.total : SERIES_COLORS.inactive,
        data: periods.map((p) => sumOf(p.counts, categoriesOf(g).map((c) => c.id))),
      })),
      { id: ALL_ATTEMPTS, name: ALL_ATTEMPTS_LABEL, color: ALL_COLOR, data: totals },
    ],
    footer: (i) => [{ color: ALL_COLOR, name: ALL_ATTEMPTS_LABEL, value: formatNumber(totals[i]) }],
    drillOf: (id, i) => ({ chartId: kind, categoryId: id, mode: ids[i] }),
  })
}

/** Month chart data from getAutoReportMonthly. */
export const autoReportMonthlyData = (months) => autoReportChartData('monthly', months.map((m) => ({ id: m.month, counts: m.counts, partial: m.partial })))
/** Day chart data from getAutoReportDaily. */
export const autoReportDailyData = (days) => autoReportChartData('daily', days.map((d) => ({ id: d.date, counts: d.counts })))

/** Period of a chart drill ("Noyabr 2026" / "03.12.2026"). */
export const autoReportModeLabel = (drill) => (!drill.mode ? null : drill.chartId === 'monthly' ? monthLabel(drill.mode) : formatDisplayDate(drill.mode))

/** Drawer title: a card label, or "Chart title — category". */
export function autoReportDrillTitle(drill) {
  if (drill.cardId) {
    const card = autoReportCardById(drill.cardId)
    if (!card) return drill.cardId
    if (card.group) return `${card.group} — ${card.label}`
    return card.id === 'successAzn3' || card.id === 'successAzn6' ? `Uğurlu — ${card.label}` : card.label
  }
  return `${AUTO_REPORT_CHARTS[drill.chartId]?.title ?? drill.chartId} — ${autoReportCategoryLabel(drill.categoryId)}`
}

/** Drill-down params of getAutoReportRows. */
export const autoReportDrillParams = (drill) => (drill.cardId ? { cardId: drill.cardId } : { chartId: drill.chartId, categoryId: drill.categoryId, mode: drill.mode })

/** Does the drill list users (user cards) or payment attempts? */
export const autoReportDrillKind = (drill) => (drill.cardId ? (autoReportCardById(drill.cardId)?.kind ?? 'ATTEMPT') : 'ATTEMPT')

/** Excel columns: payment attempts (full phone — product decision 04.12.2026). */
export const AUTO_REPORT_ATTEMPT_EXPORT_COLUMNS = [
  { header: 'Tranzaksiya ID', width: 22, type: 'id', value: (r) => r.transactionId },
  { header: 'Tarix', width: 20, type: 'datetime', value: (r) => r.attemptedAt },
  { header: 'User ID', width: 12, type: 'id', value: (r) => r.userId },
  { header: 'Mobil', width: 16, value: (r) => r.phone },
  { header: 'Paket', width: 10, value: (r) => AUTO_REPORT_PACKAGE_LABELS[r.package] ?? r.package },
  { header: 'Avtomobil', width: 14, value: (r) => r.plate },
  { header: 'Status', width: 10, value: (r) => AUTO_REPORT_STATUS_LABELS[r.status] ?? r.status },
  { header: 'Səbəb', width: 26, value: (r) => r.errorMessage ?? '' },
]

/** Excel columns: users (user cards). */
export const AUTO_REPORT_USER_EXPORT_COLUMNS = [
  { header: 'User ID', width: 12, type: 'id', value: (r) => r.userId },
  { header: 'Mobil', width: 16, value: (r) => r.phone },
  { header: 'Qeydiyyat', width: 20, type: 'datetime', value: (r) => r.registeredAt },
  { header: 'Alınan hesabat', width: 12, value: (r) => r.sold },
  { header: '3 AZN', width: 8, value: (r) => r.soldAzn3 },
  { header: '6 AZN', width: 8, value: (r) => r.soldAzn6 },
  { header: 'Uğursuz cəhd', width: 12, value: (r) => r.failed },
  { header: 'İlk alış', width: 20, type: 'datetime', value: (r) => r.firstSoldAt },
  { header: 'Son alış', width: 20, type: 'datetime', value: (r) => r.lastSoldAt },
  { header: 'Son cəhd', width: 20, type: 'datetime', value: (r) => r.lastAttemptAt },
]

/** Info sheet of the drill-down export. */
export function autoReportExportInfo({ query, drill, search, rowCount, exportedAt }) {
  const period = autoReportModeLabel(drill)
  return [
    ['Hesabat', `Abunəlik analitikası — ${AUTO_REPORT_TITLE} — ${autoReportDrillTitle(drill)}`],
    ['Mənbə', `SMSRadar istifadəçi bazası (bütün panellərlə eyni; tarixçə ${formatDisplayDate(LIFECYCLE_AS_OF_MIN)} – ${formatDisplayDate(LIFECYCLE_AS_OF_MAX)})`],
    ['Vəziyyət tarixi', asOfExportText(query.asOf, exportedAt)],
    ...(period ? [['Dövr', period]] : []),
    ['Axtarış', search ? 'Tətbiq edilib' : 'Yoxdur'],
    ['Sətir sayı', String(rowCount)],
    ['Export vaxtı', formatDisplayDateTime(exportedAt)],
    ['Qeyd', 'Avto hesabat abunəlik deyil — birdəfəlik ödənişdir (3 AZN və ya 6 AZN). Telefon nömrələri tam göstərilir.'],
  ]
}

/** smsradar-avto-hesabat_2026-12-03_monthly-SUCCESS-2026-11.xlsx */
export function autoReportExportFileName(query, drill) {
  const part = drill.cardId ?? [drill.chartId, drill.categoryId, drill.mode].filter(Boolean).join('-')
  return `smsradar-avto-hesabat_${query.asOf}_${part}.xlsx`
}
