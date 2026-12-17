import { ShieldX } from 'lucide-react'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { MESSAGES } from '../../registry/labels'

export function AccessDenied({ unconfigured = false }) {
  useDocumentTitle('Giriş qadağandır')
  return (
    <div
      role="alert"
      className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-border bg-card p-8 text-center"
    >
      <span className="flex size-10 items-center justify-center rounded-full bg-error-bg text-error-text" aria-hidden="true">
        <ShieldX size={20} />
      </span>
      <h1 className="text-section-title">Giriş qadağandır</h1>
      <p className="max-w-md text-body text-text-secondary">
        {unconfigured ? 'Avtorizasiya xidməti hələ qoşulmayıb.' : MESSAGES.accessDenied}
      </p>
    </div>
  )
}
