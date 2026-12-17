import { useEffect } from 'react'
import { useClock } from '../services/ServiceContext'
import { DEMO_REFERENCE_DATE } from '../utils/datePresets'
import { todayIn } from '../utils/dates'

const DATE_PARAMS = ['from', 'to', 'asOf', 'regFrom', 'regTo']

/** Reloads without the dates that meant "today" on the old day (a chosen past range stays). */
export function reloadOntoNewDay() {
  const url = new URL(window.location.href)
  for (const k of DATE_PARAMS) {
    const v = url.searchParams.get(k)
    if (v && v >= DEMO_REFERENCE_DATE) url.searchParams.delete(k)
  }
  window.location.replace(url.toString())
}

/**
 * The panel is live (user, 10.12.2026): "today" (the DEMO base's last day, every page's default
 * date) is fixed when the app loads. A page left open past midnight would stay on yesterday while a
 * page opened later shows the new day — so when the app clock's Baku day moves past it, the app
 * reloads onto the new day. `reload` is injectable for tests.
 */
export function useDayRollover(reload = reloadOntoNewDay, everyMs = 30_000) {
  const clock = useClock()
  useEffect(() => {
    const check = () => {
      if (todayIn(clock()) > DEMO_REFERENCE_DATE) reload()
    }
    check()
    const id = setInterval(check, everyMs)
    // a tab coming back from the background checks at once
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', check)
    }
  }, [clock, reload, everyMs])
}
