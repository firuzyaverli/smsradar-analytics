import { useCallback, useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { parseFilters, serializeFilters, withFilterPatch } from '../utils/urlFilters'

/**
 * URL-backed filter state of one page (spec §9).
 * - Invalid/unknown params are removed from the URL (replace, no history entry).
 * - The URL is the only state (user, 13.12.2026): a URL without parameters opens the standard view —
 *   page 1, the default sort, no filters, the first tab, the standard interval. Nothing is restored
 *   from storage (dates were already never restored, 12.12.2026; now page, sort and filters follow
 *   the same rule). Going back in the browser history still returns to the previous view.
 */
export function useUrlFilters(page) {
  const [params, setParams] = useSearchParams()
  const { filters, dropped } = useMemo(() => parseFilters(page, params), [page, params])
  const canonical = useMemo(() => serializeFilters(filters).toString(), [filters])

  useEffect(() => {
    if (dropped.length > 0 || params.toString() !== canonical) setParams(new URLSearchParams(canonical), { replace: true })
  }, [params, dropped, canonical, setParams])

  const setFilters = useCallback(
    (patch, options = {}) => {
      setParams((prev) => serializeFilters(withFilterPatch(parseFilters(page, prev).filters, patch)), { replace: options.replace ?? false })
    },
    [page, setParams],
  )

  return { filters, setFilters }
}
