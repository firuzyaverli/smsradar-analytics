import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { openAnalyticsDb } from '../../storage/db'
import { createAnalyticsService } from '../analyticsService'

/** Injectable clock: tests pass a fixed `now`; DEMO never depends on it. */
const ClockContext = createContext(() => new Date())

export function ClockProvider({ now, children }) {
  return <ClockContext.Provider value={now}>{children}</ClockContext.Provider>
}

export function useClock() {
  return useContext(ClockContext)
}

/** Opens IndexedDB on first use only (DEMO-only sessions never touch it). */
function lazyDb() {
  let db = null
  return () => (db ??= openAnalyticsDb())
}

const ServiceContext = createContext(null)

export function AnalyticsServiceProvider({ service, children }) {
  const now = useClock()
  const value = useMemo(() => service ?? createAnalyticsService({ getDb: lazyDb(), now }), [service, now])
  return <ServiceContext.Provider value={value}>{children}</ServiceContext.Provider>
}

export function useAnalyticsService() {
  const ctx = useContext(ServiceContext)
  if (!ctx) throw new Error('useAnalyticsService must be used inside AnalyticsServiceProvider')
  return ctx
}

const BoundsContext = createContext(null)

export function DatasetBoundsProvider({ children }) {
  const service = useAnalyticsService()
  const [bounds, setBounds] = useState({ demo: undefined, imported: undefined })
  const request = useRef(0)

  const reload = useCallback(() => {
    const id = ++request.current
    for (const dataset of ['demo', 'imported']) {
      service.getDatasetBounds(dataset).then(
        (b) => id === request.current && setBounds((prev) => ({ ...prev, [dataset]: b })),
        () => id === request.current && setBounds((prev) => ({ ...prev, [dataset]: null })),
      )
    }
  }, [service])

  /** Marks in-flight requests as stale (the ref is a request counter, not a DOM node). */
  const invalidate = useCallback(() => {
    request.current++
  }, [])

  useEffect(() => {
    reload()
    return invalidate
  }, [reload, invalidate])

  const value = useMemo(() => ({ bounds, reload }), [bounds, reload])
  return <BoundsContext.Provider value={value}>{children}</BoundsContext.Provider>
}

export function useDatasetBounds() {
  const ctx = useContext(BoundsContext)
  if (!ctx) throw new Error('useDatasetBounds must be used inside DatasetBoundsProvider')
  return ctx
}
