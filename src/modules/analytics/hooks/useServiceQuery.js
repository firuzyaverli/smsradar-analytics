import { useCallback, useEffect, useState } from 'react'
import { usePendingLoad } from './pendingQueries'

/**
 * Minimal async query hook. `load` must be memoized by the caller (useMemo/useCallback);
 * a new `load` identity or `refreshKey` means a new request. `refresh()` re-reads from the service (it never
 * regenerates mock data); the previous value is kept while reloading so the layout stays stable.
 * Loading state is derived during render — no synchronous setState inside effects.
 */
export function useServiceQuery(load, refreshKey = 0) {
  const [nonce, setNonce] = useState(0)
  const [settled, setSettled] = useState(null)

  useEffect(() => {
    if (!load) return
    let cancelled = false
    load().then(
      (data) => !cancelled && setSettled({ load, nonce, refreshKey, outcome: { ok: true, data } }),
      (error) => !cancelled && setSettled({ load, nonce, refreshKey, outcome: { ok: false, error } }),
    )
    return () => {
      cancelled = true
    }
  }, [load, nonce, refreshKey])

  const refresh = useCallback(() => setNonce((n) => n + 1), [])

  let state
  if (!load) state = { status: 'idle' }
  else if (settled && settled.load === load && settled.nonce === nonce && settled.refreshKey === refreshKey) {
    state = settled.outcome.ok ? { status: 'success', data: settled.outcome.data } : { status: 'error', error: settled.outcome.error }
  } else {
    state = settled?.outcome.ok ? { status: 'loading', previous: settled.outcome.data } : { status: 'loading' }
  }
  usePendingLoad(state.status === 'loading')
  return { state, refresh }
}
