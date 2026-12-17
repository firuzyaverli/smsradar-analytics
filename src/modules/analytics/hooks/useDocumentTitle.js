import { useEffect } from 'react'

export const APP_TITLE = 'SMSRadar Analytics'

/** Browser tab name "<Səhifə adı> · SMSRadar Analytics" (user, 13.12.2026); back to the app name on leave. */
export function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP_TITLE}` : APP_TITLE
    return () => {
      document.title = APP_TITLE
    }
  }, [title])
}
