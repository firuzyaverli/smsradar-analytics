import { ErrorState } from '../../components'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { MESSAGES } from '../../registry/labels'

/**
 * A page that failed while being drawn (or whose file could not be loaded): only its place shows
 * the error, the menu stays usable (17.12.2026). The retry reloads the browser page — drawing the
 * same thing again would fail again.
 */
export function PageError() {
  useDocumentTitle(MESSAGES.pageError.replace(/\.$/, ''))
  return <ErrorState title={MESSAGES.pageError} description={MESSAGES.pageErrorHint} onRetry={() => window.location.reload()} />
}
