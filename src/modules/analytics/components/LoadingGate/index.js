import { useCallback, useContext, useEffect, useRef, useState } from 'react'
import { PendingQueriesContext, PendingQueriesProvider, usePendingLoad } from '../../hooks/pendingQueries'
import { PageLoader } from '../StateViews'

/** Minimum time the loader is shown when `gateKey` changes (ms). */
const MIN_LOADING_MS = 400
/** The content is shown after this long even if a load is still running (ms). */
const MAX_LOADING_MS = 15_000

/**
 * One loader for a whole area: whenever `gateKey` changes (a section, a tab) the content renders
 * hidden behind PageLoader, which stays until the minimum time has passed AND every load inside
 * (useServiceQuery, lazy chunks) plus `busy` is done — the cards and charts then appear at once
 * with the new data instead of showing loaders (or the previous data) of their own.
 * Gates nest: an inner gate's loads and its own loader also keep the outer gate up.
 */
export function LoadingGate({ gateKey, busy = false, className, onReady, children }) {
  const parentTrack = useContext(PendingQueriesContext)
  const [pending, setPending] = useState(0)
  const trackLoad = useCallback(() => {
    setPending((n) => n + 1)
    const parentDone = parentTrack?.()
    let done = false
    return () => {
      if (done) return
      done = true
      setPending((n) => n - 1)
      parentDone?.()
    }
  }, [parentTrack])

  // One state per value of the key: A → B → A starts over.
  const [gate, setGate] = useState({ key: gateKey, minPassed: false, revealed: false })
  if (gate.key !== gateKey) setGate({ key: gateKey, minPassed: false, revealed: false })
  useEffect(() => {
    const update = (patch) => setGate((g) => (g.key === gateKey ? { ...g, ...patch } : g))
    const min = setTimeout(() => update({ minPassed: true }), MIN_LOADING_MS)
    // Safety net: never keep the content hidden for long, even if a load hangs.
    const max = setTimeout(() => update({ revealed: true }), MAX_LOADING_MS)
    return () => {
      clearTimeout(min)
      clearTimeout(max)
    }
  }, [gateKey])
  if (gate.key === gateKey && gate.minPassed && !gate.revealed && pending === 0 && !busy) setGate({ ...gate, revealed: true })
  const loading = gate.key !== gateKey || !gate.revealed
  usePendingLoad(loading) // keeps an outer gate up while this one is
  // `onReady`: called once the content is shown (e.g. start background preloads only then)
  const readyRef = useRef(onReady)
  useEffect(() => {
    readyRef.current = onReady
  })
  useEffect(() => {
    if (!loading) readyRef.current?.()
  }, [loading])

  return (
    <>
      {loading && <PageLoader />}
      {/* Hidden (not unmounted) while loading, so its data loads behind the loader. */}
      <div className={loading ? 'invisible h-0 overflow-hidden' : className} inert={loading} data-loading-gate={loading ? 'loading' : 'ready'}>
        <PendingQueriesProvider value={trackLoad}>{children}</PendingQueriesProvider>
      </div>
    </>
  )
}
