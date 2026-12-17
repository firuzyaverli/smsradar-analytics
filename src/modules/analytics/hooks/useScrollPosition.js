import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

/** The page may still be loading when it is opened with Back: its place is looked for this long (ms). */
const RESTORE_LIMIT_MS = 20_000
/** The user scrolls by themselves → the page is no longer moved. */
const USER_INPUT = ['wheel', 'touchstart', 'pointerdown', 'keydown']

/**
 * Where the page stands when the address changes (17.12.2026):
 * - another section opened from a link or the menu → its top;
 * - the browser's Back / Forward → the place the user left that history entry at, as soon as the
 *   content is long enough (the sections load behind a loader, so the browser cannot do it itself);
 * - a filter or a tab (the same path) → the page does not move.
 * The places live in memory only: a reload starts from the top.
 */
export function useScrollPosition() {
  const { key, pathname } = useLocation()
  const navigationType = useNavigationType()
  const places = useRef(new Map())
  const shown = useRef({ key, pathname })
  const stopRestoring = useRef(null)

  useEffect(() => {
    const before = window.history.scrollRestoration
    window.history.scrollRestoration = 'manual'
    const remember = () => {
      if (!stopRestoring.current) places.current.set(shown.current.key, window.scrollY)
    }
    window.addEventListener('scroll', remember, { passive: true })
    return () => {
      window.removeEventListener('scroll', remember)
      window.history.scrollRestoration = before
      stopRestoring.current?.()
    }
  }, [])

  useLayoutEffect(() => {
    const from = shown.current
    if (from.key === key) return
    shown.current = { key, pathname }
    stopRestoring.current?.()
    if (navigationType !== 'POP') {
      if (from.pathname !== pathname) window.scrollTo(0, 0)
      else places.current.set(key, window.scrollY)
      return
    }
    const place = places.current.get(key) ?? 0
    const stop = () => {
      stopRestoring.current = null
      clearInterval(timer)
      clearTimeout(limit)
      for (const type of USER_INPUT) window.removeEventListener(type, stop)
    }
    const tryPlace = () => {
      window.scrollTo(0, place)
      const loading = document.querySelector('[data-loading-gate="loading"]')
      if (!loading && Math.abs(window.scrollY - place) < 2) stop()
    }
    const timer = setInterval(tryPlace, 50)
    const limit = setTimeout(stop, RESTORE_LIMIT_MS)
    for (const type of USER_INPUT) window.addEventListener(type, stop, { passive: true })
    stopRestoring.current = stop
    tryPlace()
  }, [key, pathname, navigationType])
}
