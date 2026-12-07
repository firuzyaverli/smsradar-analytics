import { useMemo, useState } from 'react'
import { Banner, DateRangeFilter, ErrorState, LoadingSkeleton, PageHeader, RefreshButton, UnavailableState } from '../../components'
import { missingDaysInRange } from '../../dataset/switchRange'
import { pageKind, useDateRange, usePresetOf } from '../../hooks/useDateRange'
import { usePendingLoad } from '../../hooks/pendingQueries'
import { useServiceQuery } from '../../hooks/useServiceQuery'
import { MESSAGES } from '../../registry/labels'
import { useAnalyticsService, useDatasetBounds } from '../../services/ServiceContext'

/**
 * Shared page frame: title, date filter and refresh, plus the dataset/availability states every
 * page shares (spec §8–§9). The header is the title only — no description, source label,
 * "Son yenilənmə" or "Cari gün — ilkin məlumat" banner.
 * `dateRangeInContent`: the date filter + refresh go to the page (ctx.dateControls, e.g. next to
 * the table filters) instead of the header — but only while the content renders; in the
 * unavailable/error states they stay in the header so the range can still be changed (hidden while loading).
 */
export function PageScaffold({
  page,
  title,
  keepLayoutWhenUnavailable = false,
  refreshSignal = 0,
  importedEmptyAction,
  hideDateRange = false,
  dateRangeInContent = false,
  children,
}) {
  const service = useAnalyticsService()
  const { bounds } = useDatasetBounds()
  const { dataset, range, selected, loading, actualToday, setSelected } = useDateRange(page)
  const preset = usePresetOf(selected, dataset, actualToday)
  usePendingLoad(loading) // the imported dataset's bounds
  const detail = pageKind(page) === 'detail'
  const importedBounds = bounds.imported ?? null

  const from = range?.from
  const to = range?.to
  const load = useMemo(
    () => (from && to ? () => service.getDailyMetrics({ dataset, from, to }) : null),
    [service, dataset, from, to],
  )
  const { state, refresh } = useServiceQuery(load, refreshSignal)
  const [refreshToken, setRefreshToken] = useState(0)
  const onRefresh = () => {
    refresh()
    setRefreshToken((t) => t + 1)
  }

  const result = state.status === 'success' ? state.data : state.status === 'loading' ? state.previous : undefined
  const isLoading = loading || state.status === 'loading'
  const missing = range && result ? missingDaysInRange(range, result.data) : []

  const dateControls = (
    <>
      {!hideDateRange && (
        <DateRangeFilter
          dataset={dataset}
          selected={selected}
          preset={preset}
          actualToday={actualToday}
          importedBounds={importedBounds}
          onChange={setSelected}
          disabled={dataset === 'imported' && !importedBounds}
        />
      )}
      <RefreshButton onRefresh={onRefresh} loading={isLoading} />
    </>
  )

  let body
  // with dateRangeInContent: 'content' → controls in the page; 'loading' → nowhere (no jump); else header
  let placement = 'header'
  if (dataset === 'imported' && !loading && !importedBounds) {
    body = (
      <UnavailableState
        title={MESSAGES.importedEmpty}
        action={importedEmptyAction}
      />
    )
  } else if (detail && dataset === 'imported') {
    body = <UnavailableState title={MESSAGES.detailUnavailableForDataset} />
  } else if (state.status === 'error') {
    body = <ErrorState onRetry={onRefresh} />
  } else if (!range || !result) {
    placement = 'loading'
    body = <LoadingSkeleton rows={4} />
  } else if (result.availability === 'UNAVAILABLE' && !keepLayoutWhenUnavailable && !hideDateRange) {
    body = <UnavailableState title={MESSAGES.noDataInRange} />
  } else {
    placement = 'content'
    body = children({
      page,
      range,
      dataset,
      metrics: result,
      refreshToken: refreshToken + refreshSignal,
      dateControls: dateRangeInContent ? dateControls : null,
    })
  }

  return (
    <>
      <PageHeader title={title} actions={dateRangeInContent && placement !== 'header' ? null : dateControls} />
      {!hideDateRange && result && result.availability === 'PARTIAL' && missing.length > 0 && !(detail && dataset === 'imported') && (
        <Banner tone="warning">{MESSAGES.partialRange}</Banner>
      )}
      {body}
    </>
  )
}
