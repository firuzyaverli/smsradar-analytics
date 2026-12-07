import { AlertTriangle, Ban, Inbox, Loader2, RotateCw } from 'lucide-react'
import { MESSAGES } from '../../registry/labels'

function StateFrame({ icon, title, description, action, tone }) {
  return (
    <div
      className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-border bg-card p-8 text-center"
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <span
        className={
          tone === 'error'
            ? 'flex size-10 items-center justify-center rounded-full bg-error-bg text-error-text'
            : 'flex size-10 items-center justify-center rounded-full bg-neutral-bg text-neutral-text'
        }
        aria-hidden="true"
      >
        {icon}
      </span>
      <p className="text-section-title text-text-primary">{title}</p>
      {description && <div className="max-w-md text-body text-text-secondary">{description}</div>}
      {action}
    </div>
  )
}

/** Real empty result (data exists, nothing matched / 0). */
export function EmptyState(props) {
  return <StateFrame icon={<Inbox size={20} />} tone="neutral" {...props} />
}

/** Data is not available for this dataset/range (null, not 0). */
export function UnavailableState(props) {
  return <StateFrame icon={<Ban size={20} />} tone="neutral" {...props} />
}

export function ErrorState({ onRetry, ...props }) {
  return (
    <StateFrame
      icon={<AlertTriangle size={20} />}
      tone="error"
      title={props.title ?? MESSAGES.genericError}
      description={props.description}
      action={
        onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card px-4 text-body hover:bg-neutral-bg"
          >
            <RotateCw size={16} aria-hidden="true" /> Yenidən cəhd et
          </button>
        )
      }
    />
  )
}

/** Whole-page loading (section switch): a visible spinner card, not page-coloured skeleton rows. */
export function PageLoader({ label = 'Səhifə yüklənir…' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex min-h-[320px] flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-border bg-card p-8"
    >
      <Loader2 size={32} className="animate-spin text-primary" aria-hidden="true" />
      <span className="text-body text-text-secondary">{label}</span>
    </div>
  )
}

export function LoadingSkeleton({ rows = 3, label = 'Yüklənir…' }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-[var(--table-row-height)] animate-pulse rounded-[var(--radius-card)] bg-neutral-bg" />
      ))}
    </div>
  )
}
