import { createContext, useContext, useEffect } from 'react'

/**
 * In-flight loads of the current page, counted by the layout: on a section switch the page
 * stays behind one page loader until every load is done, instead of each card showing its own.
 * The value is `track()`, which counts one load and returns its "done" function.
 */
export const PendingQueriesContext = createContext(null)

export const PendingQueriesProvider = PendingQueriesContext.Provider

/** Counts one pending load while `active` is true (no-op outside the layout). */
export function usePendingLoad(active) {
  const track = useContext(PendingQueriesContext)
  useEffect(() => {
    if (!active || !track) return
    return track()
  }, [active, track])
}

/** A Suspense fallback that keeps the page loader up while a lazy chunk loads. */
export function PendingFallback({ children = null }) {
  usePendingLoad(true)
  return children
}
