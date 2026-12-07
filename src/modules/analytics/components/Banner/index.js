import { AlertTriangle, Info } from 'lucide-react'

const TONES = {
  warning: 'border-warning-border bg-warning-bg text-warning-text',
  info: 'border-border bg-neutral-bg text-text-primary',
  error: 'border-error-text/30 bg-error-bg text-error-text',
}

export function Banner({ tone = 'info', children }) {
  const Icon = tone === 'info' ? Info : AlertTriangle
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2 rounded-[var(--radius-card)] border px-4 py-3 text-body ${TONES[tone]}`}
    >
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  )
}
