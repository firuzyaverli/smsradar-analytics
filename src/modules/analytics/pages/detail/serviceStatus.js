import { StatusLabel } from '../../components'
import { serviceStatusLabel } from '../../registry/labels'

const STATUS_ORDER = ['ACTIVE', 'NO_BALANCE', 'PENDING', 'INACTIVE', 'CANCELLED']

/**
 * A user's subscriptions of one service on a day, grouped by the status as the service names it
 * (Silinən / Deaktiv; Gözləmədə reads Balans yoxdur): [{ status, label, count }], Aktiv first.
 */
const groupsOf = (list, service) => {
  const groups = new Map()
  const sorted = [...list].sort((a, b) => STATUS_ORDER.indexOf(a) - STATUS_ORDER.indexOf(b))
  for (const status of sorted) {
    const label = serviceStatusLabel(service, status)
    const g = groups.get(label)
    if (g) g.count++
    else groups.set(label, { status, label, count: 1 })
  }
  return [...groups.values()]
}

/**
 * One format for every cell (bug 5a, 18.12.2026): always the status names; with several
 * subscriptions (e.g. 3 cars) each name gets its count — "Aktiv × 2 · Balans yoxdur × 1",
 * like the Avto hesabat column ("3 AZN × 2").
 */
export const statusesText = (list, service) => {
  if (list.length === 0) return null
  return groupsOf(list, service)
    .map((g) => (list.length > 1 ? `${g.label} × ${g.count}` : g.label))
    .join(' · ')
}

export const noValue = <span className="text-text-secondary">—</span>

export function ServiceCell({ list, service }) {
  if (list.length === 0) return noValue
  const groups = groupsOf(list, service)
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      {groups.map((g, i) => (
        <span key={g.label} className="inline-flex items-center gap-1">
          {i > 0 && <span className="text-text-secondary">·</span>}
          <StatusLabel status={g.status} service={service} />
          {list.length > 1 && <span className="tabular-nums text-table-cell">× {g.count}</span>}
        </span>
      ))}
    </span>
  )
}
