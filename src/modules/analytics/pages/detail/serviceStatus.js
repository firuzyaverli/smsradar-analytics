import { StatusLabel } from '../../components'
import { SUBSCRIPTION_STATUS_LABELS } from '../../registry/labels'

/** A user's subscriptions of one service on a day: one → its status; several (e.g. 3 cars) → "2 aktiv / 3". */
export const statusesText = (list) => {
  if (list.length === 0) return null
  if (list.length === 1) return SUBSCRIPTION_STATUS_LABELS[list[0]]
  return `${list.filter((s) => s === 'ACTIVE').length} aktiv / ${list.length}`
}

export const noValue = <span className="text-text-secondary">—</span>

export function ServiceCell({ list }) {
  if (list.length === 0) return noValue
  if (list.length === 1) return <StatusLabel status={list[0]} />
  return <span className="tabular-nums">{statusesText(list)}</span>
}
