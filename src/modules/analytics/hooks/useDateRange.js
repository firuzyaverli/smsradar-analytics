import { useCallback, useMemo } from 'react'
import { useClock, useDatasetBounds } from '../services/ServiceContext'
import { defaultRange, effectiveRange, lastDayBefore, matchPreset } from '../utils/datePresets'
import { todayIn } from '../utils/dates'
import { DETAIL_PAGES } from '../utils/urlFilters'
import { useUrlFilters } from './useUrlFilters'

export function pageKind(page) {
  return DETAIL_PAGES.includes(page) ? 'detail' : 'overview'
}

/** Date range of a page (user request): the fields start empty and each bound is optional. */
export function useDateRange(page) {
  const { filters, setFilters } = useUrlFilters(page)
  const { bounds } = useDatasetBounds()
  const now = useClock()
  const actualToday = todayIn(now())
  const dataset = filters.dataset
  const importedBounds = bounds.imported
  const loading = dataset === 'imported' && importedBounds === undefined

  const selected = useMemo(() => ({ from: filters.from, to: filters.to }), [filters.from, filters.to])
  const range = useMemo(() => {
    if (loading) return null
    return effectiveRange(selected, defaultRange(dataset, actualToday, importedBounds ?? null))
  }, [selected, loading, dataset, actualToday, importedBounds])

  const setSelected = useCallback((r) => setFilters({ from: r.from, to: r.to }), [setFilters])

  return { dataset, range, selected, loading, actualToday, setSelected }
}

/** Preset label of the fields — only when both are filled and match a preset exactly. */
export function usePresetOf(selected, dataset, actualToday) {
  const { bounds } = useDatasetBounds()
  if (!selected.from || !selected.to) return null
  return matchPreset({ from: selected.from, to: lastDayBefore(selected.to) }, dataset, actualToday, bounds.imported ?? null)
}
