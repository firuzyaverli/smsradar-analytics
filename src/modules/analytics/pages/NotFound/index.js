import { Link } from 'react-router'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { MESSAGES } from '../../registry/labels'
import { DEFAULT_PATH } from '../../routes/navigation'

export function NotFound() {
  // the message ends with a dot; a tab name does not (user, 14.12.2026)
  useDocumentTitle(MESSAGES.notFound.replace(/\.$/, ''))
  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-border bg-card p-8 text-center">
      <h1 className="text-section-title">{MESSAGES.notFound}</h1>
      <Link to={DEFAULT_PATH} className="text-body text-primary underline-offset-2 hover:underline">
        Ümumi panelə qayıt
      </Link>
    </div>
  )
}
