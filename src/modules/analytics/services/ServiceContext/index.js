import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { lazyDb } from '../../storage/lazyDb'
import { createLiveService } from '../worker/workerService'

/** Injectable clock: tests pass a fixed `now`; DEMO never depends on it. */
const ClockContext = createContext(() => new Date())

export function ClockProvider({ now, children }) {
  return <ClockContext.Provider value={now}>{children}</ClockContext.Provider>
}

export function useClock() {
  return useContext(ClockContext)
}

const ServiceContext = createContext(null)

const MINUTE = 60_000
const minuteOf = (date) => Math.floor(date.getTime() / MINUTE) * MINUTE

/**
 * ONE base, ONE moment for the whole app (user, 10.12.2026): every page reads the same DEMO base
 * as of the same minute, so the same number is the same everywhere. The moment is shared by all
 * pages (opening another page does not move it); when the minute changes, a new service is made
 * and every page on screen reloads together onto the new minute (the panel is live).
 * The DEMO base is built and read in a Web Worker (worker/), so the page never freezes meanwhile.
 */
export function AnalyticsServiceProvider({ service, children }) {
  const clock = useClock()
  const [getDb] = useState(lazyDb)
  const [moment, setMoment] = useState(() => minuteOf(clock()))
  useEffect(() => {
    if (service) return undefined
    const id = setInterval(() => setMoment((m) => Math.max(m, minuteOf(clock()))), 5_000)
    return () => clearInterval(id)
  }, [service, clock])
  const value = useMemo(
    () => service ?? createLiveService({ getDb, momentMs: moment }),
    [service, getDb, moment],
  )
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
