import { CHARGE_STATUS_LABELS, SUBSCRIPTION_STATUS_LABELS } from '../../registry/labels'

/** Status colors (spec §10). Text is always shown — color is never the only signal. */
const COLOR = {
  ACTIVE: 'var(--color-success)',
  SUCCESS: 'var(--color-success)',
  INACTIVE: 'var(--color-danger)',
  FAILED: 'var(--color-danger)',
  NO_BALANCE: 'var(--color-danger)',
  CANCELLED: 'var(--color-text-secondary)',
  PENDING: 'var(--color-warning)',
  UNKNOWN: 'var(--color-unknown)',
}

export function StatusLabel({ status, kind = 'subscription' }) {
  const label =
    kind === 'charge'
      ? CHARGE_STATUS_LABELS[status]
      : SUBSCRIPTION_STATUS_LABELS[status]
  return (
    <span className="inline-flex items-center gap-1.5 text-table-cell">
      <span className="size-2 rounded-full" style={{ background: COLOR[status] }} aria-hidden="true" />
      {label}
    </span>
  )
}
