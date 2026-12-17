import { useDocumentTitle } from '../../hooks/useDocumentTitle'

/** Page title + meta on the left, toolbar (date range, refresh) on the right; stacks below xl. The browser tab shows the title too. */
export function PageHeader({ title, description, actions }) {
  useDocumentTitle(title)
  return (
    <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
      <div className="min-w-0">
        <h1 className="text-page-title text-text-primary">{title}</h1>
        {description && <div className="mt-1 text-body text-text-secondary">{description}</div>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-start gap-2 xl:shrink-0 xl:justify-end">{actions}</div>}
    </div>
  )
}
