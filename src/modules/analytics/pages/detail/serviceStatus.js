import { StatusLabel } from '../../components'
import { serviceStatusLabel } from '../../registry/labels'

/**
 * A user's subscriptions of one service on a day: one → its status (named as the service names it:
 * Silinən / Deaktiv); several (e.g. 3 cars) → "2 aktiv / 3".
 */
export const statusesText = (list, service) => {
  if (list.length === 0) return null
  if (list.length === 1) return serviceStatusLabel(service, list[0])
  return `${list.filter((s) => s === 'ACTIVE').length} aktiv / ${list.length}`
}

export const noValue = <span className="text-text-secondary">—</span>

export function ServiceCell({ list, service }) {
  if (list.length === 0) return noValue
  if (list.length === 1) return <StatusLabel status={list[0]} service={service} />
  return <span className="tabular-nums">{statusesText(list, service)}</span>
}
