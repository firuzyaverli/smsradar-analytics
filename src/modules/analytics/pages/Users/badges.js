import { USER_ACCOUNT_STATUS_LABELS } from '../../registry/labels'

/** Pill colours of the account Status column. Text is always shown (spec §10). */
const ACCOUNT_COLOR = {
  ACTIVE: 'var(--color-success)',
  DELETED: 'var(--color-text-secondary)',
}

function Pill({ color, children }) {
  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-caption font-medium"
      style={{ color: `color-mix(in srgb, ${color} 80%, black)`, background: `color-mix(in srgb, ${color} 14%, transparent)` }}
    >
      {children}
    </span>
  )
}

export function AccountStatusBadge({ status }) {
  return <Pill color={ACCOUNT_COLOR[status]}>{USER_ACCOUNT_STATUS_LABELS[status]}</Pill>
}
