import { statusColorOf } from '../../charts/palette'
import { CHARGE_STATUS_LABELS, serviceStatusLabel, SUBSCRIPTION_STATUS_LABELS, VEHICLE_STATUS_LABELS } from '../../registry/labels'

/**
 * Status colors come from the one palette (statusColorOf). Text is always shown — color is never the only signal.
 * `service`: a subscription status named as that service names it (serviceStatusLabel: Silinən / Deaktiv).
 */
export function StatusLabel({ status, kind = 'subscription', service }) {
  const label = service
    ? serviceStatusLabel(service, status)
    : kind === 'charge'
      ? CHARGE_STATUS_LABELS[status]
      : kind === 'vehicle'
        ? VEHICLE_STATUS_LABELS[status]
        : SUBSCRIPTION_STATUS_LABELS[status]
  return (
    <span className="inline-flex items-center gap-1.5 text-table-cell">
      <span className="size-2 rounded-full" style={{ background: statusColorOf(status) }} aria-hidden="true" />
      {label}
    </span>
  )
}
