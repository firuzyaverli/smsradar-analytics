import { useCallback, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { parseFilters, serializeFilters, withFilterPatch } from '../utils/urlFilters'

const STORAGE_PREFIX = 'smsradar-analytics:filters:'

/**
 * URL-backed filter state of one page (spec §9).
 * - Invalid/unknown params are removed from the URL (replace, no history entry).
 * - The last validated query is kept in sessionStorage and restored when the page is
 *   opened without any query. Free-text search is never part of it.
 */
export function useUrlFilters(page) {
  const [params, setParams] = useSearchParams()
  const { filters, dropped } = useMemo(() => parseFilters(page, params), [page, params])
  const canonical = useMemo(() => serializeFilters(filters).toString(), [filters])

  useEffect(() => {
    // Opened without page filters (only the global `dataset` or nothing) → restore this page's last filters.
    if ([...params.keys()].every((k) => k === 'dataset')) {
      const saved = readSaved(page)
      if (saved) {
        const restoredFilters = parseFilters(page, new URLSearchParams(saved)).filters
        const next = { ...restoredFilters, dataset: filters.dataset }
        // A date range chosen for another dataset is not carried over.
        if (restoredFilters.dataset !== filters.dataset) {
          delete next.from
          delete next.to
        }
        const restored = serializeFilters(next).toString()
        if (restored !== params.toString()) {
          setParams(new URLSearchParams(restored), { replace: true })
          return
        }
      }
    }
    if (dropped.length > 0 || params.toString() !== canonical) {
      setParams(new URLSearchParams(canonical), { replace: true })
      return
    }
    writeSaved(page, canonical)
  }, [page, params, dropped, canonical, filters.dataset, setParams])

  const setFilters = useCallback(
    (patch, options = {}) => {
      setParams(
        (prev) => {
          const current = parseFilters(page, prev).filters
          const next = serializeFilters(withFilterPatch(current, patch))
          // Persist the user's choice right away: an explicitly cleared query must not be
          // mistaken for a fresh visit and "restored" from the previous filters idempotent.
          writeSaved(page, next.toString())
          return next
        },
        { replace: options.replace ?? false },
      )
    },
    [page, setParams],
  )

  return { filters, setFilters }
}

function readSaved(page) {
  try {
    return sessionStorage.getItem(STORAGE_PREFIX + page)
  } catch {
    return null
  }
}

function writeSaved(page, query) {
  try {
    if (query) sessionStorage.setItem(STORAGE_PREFIX + page, query)
    else sessionStorage.removeItem(STORAGE_PREFIX + page)
  } catch {
    // Storage unavailable (private mode) — URL state still works.
  }
}
