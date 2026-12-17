import { SERVICE_FILTER_LABELS } from '../../registry/labels'
import { formatDisplayDate } from '../../utils/dates'
import { describeFilters } from '../detail/detailModel'

/**
 * Log cell of a Set, taken only from the İstifadəçilər filters (the dialog has no picker):
 * - Premium + İmtahan both Aktiv → "Premium + İmtahan aktiv" / Aktiv (its only column)
 * - only one of Avtomobillər / Sürücülük vəsiqələri / Premium / İmtahan → its row
 *   ("Avtomobillər", "Vəsiqələr", "Premium istifadəçiləri", "İmtahan istifadəçiləri");
 *   Aktiv → Aktiv column, Aktiv + Balans yoxdur → Hamısı column, Balans yoxdur → no cell.
 *   The value is the number of those subscriptions on the day.
 * - only Kart (Kart əlavə edənlər, cumulative up to the day) → "Kart müştəriləri" / Hamısı.
 * - only Loto şansları → "Loto şansları" / Hamısı (the value is the users' chances, not users).
 * - only Avto hesabat → its "3 AZN" or "6 AZN" row / Hamısı (the value is the sold reports, not users).
 * Anything else → no cell (Set is not possible; the dialog says which filter to choose).
 */
export function suggestLogTarget(params) {
  const { vehicles, licenses, exam, premium, card, report, lottery } = params
  const products = [vehicles, licenses, exam, premium, card].filter(Boolean).length
  if (lottery) return !products && !report ? { category: 'CHANCE', column: 'ALL' } : null
  // Avto hesabat: 3 AZN and 6 AZN have their own rows; mixed with another product there is no single row.
  if (report) return products || !report.startsWith('AZN_') ? null : { category: report === 'AZN_6' ? 'AUTO_REPORT_AZN6' : 'AUTO_REPORT_AZN3', column: 'ALL' }
  if (exam && premium && products === 2) return exam === 'ACTIVE' && premium === 'ACTIVE' ? { category: 'PREMIUM_EXAM_ACTIVE', column: 'ACTIVE' } : null
  if (products !== 1) return null
  // the Log row counts everyone who ever added a card (Ümumi)
  if (card) return card === 'ADDED' ? { category: 'CARD_CUSTOMERS', column: 'ALL' } : null
  const [status, category] = vehicles ? [vehicles, 'VEHICLES'] : licenses ? [licenses, 'DRIVING_LICENSES'] : premium ? [premium, 'PREMIUM_USERS'] : [exam, 'EXAM']
  const column = STATUS_COLUMN[status ?? '']
  return column ? { category, column } : null
}

/** Service filter → Log column: Aktiv → Aktiv, Aktiv + Balans yoxdur → Hamısı; Balans yoxdur is not logged. */
const STATUS_COLUMN = { ACTIVE: 'ACTIVE', OPEN: 'ALL' }

const PRODUCT_LABELS = { vehicles: 'Avtomobillər', licenses: 'Sürücülük vəsiqələri', exam: 'İmtahan', premium: 'Premium' }

/** Why the filters match no Log row (shown in the Set dialog); null when they do. */
export function logTargetProblem(params) {
  if (suggestLogTarget(params)) return null
  const chosen = [
    ...(Object.keys(PRODUCT_LABELS)).filter((k) => params[k]).map((k) => PRODUCT_LABELS[k]),
    ...(params.card ? ['Kart'] : []),
    ...(params.report ? ['Avto hesabat'] : []),
    ...(params.lottery ? ['Loto şansları'] : []),
  ]
  if (chosen.length === 0) return 'Sahə seçilməyib. Avtomobillər, Sürücülük vəsiqələri, İmtahan, Premium, Kart, Avto hesabat və ya Loto şansları filtrlərindən birini seçin.'
  if (params.exam && params.premium && chosen.length === 2) return 'Premium və İmtahan birlikdə yalnız ikisi də Aktiv olanda Log-a yazılır.'
  if (chosen.length > 1) return `Bir neçə sahə seçilib (${chosen.join(', ')}). Log-a yazmaq üçün yalnız birini saxlayın.`
  if (params.card) return 'Kart: Log-a yalnız "Kart əlavə edənlər (Ümumi)" yazılır.'
  if (params.report) return 'Avto hesabat: Log-a yalnız 3 AZN və ya 6 AZN yazılır.'
  const key = (Object.keys(PRODUCT_LABELS)).find((k) => params[k])
  const status = key ? params[key] : undefined
  const statusLabel = status && status in SERVICE_FILTER_LABELS ? SERVICE_FILTER_LABELS[status] : status
  return `${key ? PRODUCT_LABELS[key] : ''}: "${statusLabel}" Log-a yazılmır. Aktiv (Aktiv sütunu) və ya Aktiv + Balans yoxdur (Hamısı sütunu) seçin.`
}

/** Filters behind a Set value (cell tooltip). An empty registration range reads "…-dək <to>". */
export function setFiltersLabel(fields, r) {
  const parts = describeFilters(fields, r.params).map(([k, v]) => `${k}: ${v}`)
  if (!r.params.regFrom && !r.params.regTo) parts.unshift(`Qeydiyyat tarixi: ${formatDisplayDate(r.to)}-dək`)
  if (r.search) parts.push('Axtarış tətbiq edilib')
  return parts.join(' · ')
}
