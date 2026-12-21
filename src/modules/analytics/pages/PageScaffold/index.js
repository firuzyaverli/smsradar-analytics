import { useMemo, useState } from 'react'
import { Banner, DateRangeFilter, ErrorState, LoadingSkeleton, PageHeader, RefreshButton, UnavailableState } from '../../components'
import { missingDaysInRange } from '../../dataset/switchRange'
import { pageKind, useDateRange, usePresetOf } from '../../hooks/useDateRange'
import { usePendingLoad } from '../../hooks/pendingQueries'
import { useServiceQuery } from '../../hooks/useServiceQuery'
import { DEMO_CONFIG } from '../../mock/config'
import { demoHistoryFrom } from '../../mock/generator'
import { MESSAGES } from '../../registry/labels'
import { useAnalyticsService, useDatasetBounds } from '../../services/ServiceContext'
import { formatDisplayDate } from '../../utils/dates'

/**
 * Shared page frame: title, date filter and refresh, plus the dataset/availability states every
 * page shares (spec §8–§9). The header is the title only — no description, source label,
 * "Son yenilənmə" or "Cari gün — ilkin məlumat" banner.
 */
export function PageScaffold({
  page,
  title,
  keepLayoutWhenUnavailable = false,
  refreshSignal = 0,
  importedEmptyAction,
  hideDateRange = false,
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

  // A range that starts before the data (17.12.2026): say from which day there is data.
  const firstDay = bounds[dataset]?.first
  const startsBeforeData = Boolean(range && firstDay && range.from < firstDay)
  const dataStart = startsBeforeData
    ? `Məlumat ${formatDisplayDate(firstDay)} tarixindən başlayır.${
        dataset === 'demo' ? ` Abunəlik tarixçəsi daha əvvəldən, ${formatDisplayDate(demoHistoryFrom(DEMO_CONFIG))} tarixindən var — yalnız Abunəlik analitikasında.` : ''
      }`
    : null

  const dateControls = (
    <>
      {!hideDateRange && (
        <DateRangeFilter
          dataset={dataset}
          selected={selected}
          applied={range}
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
  let contentShown = false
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
    body = <LoadingSkeleton rows={4} />
  } else if (result.availability === 'UNAVAILABLE' && !keepLayoutWhenUnavailable && !hideDateRange) {
    body = <UnavailableState title={MESSAGES.noDataInRange} description={dataStart} />
  } else {
    contentShown = true
    body = children({
      page,
      range,
      dataset,
      metrics: result,
      refreshToken: refreshToken + refreshSignal,
    })
  }

  return (
    <>
      <PageHeader title={title} actions={dateControls} />
      {!hideDateRange && result && missing.length > 0 && !(detail && dataset === 'imported') && (result.availability === 'PARTIAL' || (dataStart && contentShown)) && (
        <Banner tone="warning">
          {MESSAGES.partialRange}
          {dataStart && <span data-data-start={firstDay}> {dataStart}</span>}
        </Banner>
      )}
      {body}
    </>
  )
}
