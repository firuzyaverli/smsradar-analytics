import { useState } from 'react'
import { formatDisplayDate } from '../../utils/dates'

/**
 * A from/to pair checked as a pair (user, 14.12.2026): each field is checked against the other's
 * CURRENT value, after either one changes. A typed pair that is out of order is kept in the fields
 * (`shown`) with `error`, and nothing is applied; once the other field puts it in order, the whole
 * pair is applied at once — the applied range never mixes an old bound with a new one.
 * `applied` = { from, to } in effect (URL); `apply(next)` applies a valid pair.
 */
export function useDatePair(applied, apply) {
  const [pending, setPending] = useState(null)
  const basis = `${applied.from ?? ''}|${applied.to ?? ''}`
  // a pending pair belongs to the range it was typed over: a preset / the URL / a reset drops it
  const live = pending && pending.basis === basis ? pending : null
  const shown = live ?? applied
  const set = (which, value) => {
    const next = { from: shown.from, to: shown.to, [which]: value }
    if (next.from && next.to && next.from > next.to) {
      setPending({ basis, ...next })
      return
    }
    setPending(null)
    if (next.from !== applied.from || next.to !== applied.to) apply(next)
  }
  const error = live ? `Başlanğıc tarix (${formatDisplayDate(live.from)}) son tarixdən (${formatDisplayDate(live.to)}) sonra ola bilməz` : null
  return { shown, set, reset: () => setPending(null), error }
}
