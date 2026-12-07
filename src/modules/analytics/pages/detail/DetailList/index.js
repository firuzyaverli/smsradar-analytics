import { Download } from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'
import {
  Banner,
  DataTable,
  DateInput,
  EmptyState,
  ErrorState,
  IdFilter,
  LoadingSkeleton,
  Pagination,
  SelectFilter,
  TextFilter,
  UnavailableState,
} from '../../../components'
import { downloadXlsx } from '../../../excel/download'
import { writeTableXlsx } from '../../../excel/workbook'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useServiceQuery } from '../../../hooks/useServiceQuery'
import { useUrlFilters } from '../../../hooks/useUrlFilters'
import { usePermission } from '../../../permissions'
import { MESSAGES } from '../../../registry/labels'
import { looksLikeFullPhone } from '../../../services/detailQueries'
import { useClock } from '../../../services/ServiceContext'
import { addDays } from '../../../utils/dates'
import { formatNumber } from '../../../utils/format'
import { pageCount } from '../../../utils/pagination'
import { DEFAULT_PAGE_SIZE } from '../../../utils/urlFilters'
import { describeFilters, DETAIL_EXPORT_LIMIT, detailExportFileName, detailInfoRows, nextSort, paramsOf } from '../detailModel'

const toolbarBtn =
  'inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card px-3 text-body text-text-primary hover:bg-neutral-bg disabled:opacity-50'

/**
 * Shared body of the four detail pages (spec §12): toolbar (search, structured filters,
 * export), sortable table, pagination and the availability states.
 * Structured filters, sort and pagination live in the URL; search/phone/DQN in state only.
 */
export function DetailList(props) {
  const { ctx, fields, fixedParams, columns, sortKeys, defaultSort, load, exportSpec } = props
  const { range, dataset, refreshToken, page: pageId } = ctx
  const { filters, setFilters } = useUrlFilters(pageId)
  const canExport = usePermission('analytics.export')
  const now = useClock()
  const hintId = useId()

  // ---- Sensitive inputs: component state only (spec §9) ----
  const [search, setSearch] = useState('')
  const [sensitive, setSensitive] = useState({})
  const debouncedSearch = useDebouncedValue(search.trim())
  const debouncedSensitive = useDebouncedValue(sensitive)
  const resetPage = () => {
    if ((filters.page ?? 1) > 1) setFilters({ page: undefined }, { replace: true })
  }

  const pageNo = filters.page ?? 1
  const pageSize = filters.pageSize ?? DEFAULT_PAGE_SIZE
  const sortValid = filters.sortBy !== undefined && sortKeys.includes(filters.sortBy)
  const sort = { by: sortValid ? (filters.sortBy) : defaultSort, order: sortValid ? (filters.sortOrder ?? 'desc') : 'desc' }

  const params = useMemo(() => {
    const out = { ...fixedParams }
    for (const f of fields) {
      for (const p of paramsOf(f)) {
        const v = filters[p]
        if (typeof v === 'string') out[p] = v
      }
    }
    return out
  }, [fields, filters, fixedParams])

  const request = useMemo(
    () => ({
      dataset,
      from: range.from,
      to: range.to,
      page: pageNo,
      pageSize,
      sortBy: sort.by,
      sortOrder: sort.order,
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      params,
      sensitive: debouncedSensitive,
    }),
    [dataset, range.from, range.to, pageNo, pageSize, sort.by, sort.order, debouncedSearch, params, debouncedSensitive],
  )
  const loader = useMemo(() => () => load(request), [load, request])
  const { state, refresh } = useServiceQuery(loader, refreshToken)
  const result = state.status === 'success' ? state.data : state.status === 'loading' ? state.previous : undefined
  const busy = state.status === 'loading'

  // A page beyond the last one (e.g. after narrowing filters via back/forward) → last page.
  const total = state.status === 'success' ? state.data.data.total : null
  useEffect(() => {
    if (total !== null && total > 0 && pageNo > pageCount(total, pageSize)) {
      setFilters({ page: pageCount(total, pageSize) }, { replace: true })
    }
  }, [total, pageNo, pageSize, setFilters])

  const [exportState, setExportState] = useState({ status: 'idle' })

  const structuredActive = fields.some((f) => paramsOf(f).some((p) => params[p] !== undefined))
  const sensitiveActive = search.trim() !== '' || Object.values(sensitive).some((v) => v && v.trim() !== '')
  const resetFilters = () => {
    setSearch('')
    setSensitive({})
    const patch = {}
    for (const f of fields) for (const p of paramsOf(f)) patch[p] = undefined
    setFilters(Object.keys(patch).length ? patch : { page: undefined }, { replace: false })
  }

  const fullPhone = looksLikeFullPhone(search) || looksLikeFullPhone(sensitive.phone ?? '')

  const runExport = async () => {
    setExportState({ status: 'running', progress: 0 })
    try {
      const all = await load({ ...request, page: 1, pageSize: DETAIL_EXPORT_LIMIT + 1 })
      if (all.data.total > DETAIL_EXPORT_LIMIT) {
        setExportState({ status: 'limit', total: all.data.total })
        return
      }
      const structured = [...(props.fixedInfo ?? []), ...describeFilters(fields, params)]
      const bytes = await writeTableXlsx(
        {
          sheetName: exportSpec.title,
          columns: exportSpec.columns.map((c) => ({ header: c.header, ...(c.width ? { width: c.width } : {}) })),
          rows: all.data.rows.map((r) => exportSpec.columns.map((c) => c.value(r))),
        },
        detailInfoRows({
          title: exportSpec.title,
          dataset,
          from: range.from,
          to: range.to,
          filters: structured,
          sensitiveApplied: request.search !== undefined || Object.values(request.sensitive).some(Boolean),
          rowCount: all.data.rows.length,
          exportedAt: now(),
        }),
        (progress) => setExportState({ status: 'running', progress }),
      )
      downloadXlsx(bytes, detailExportFileName(exportSpec.slug, dataset, range.from, range.to))
      setExportState({ status: 'idle' })
    } catch {
      setExportState({ status: 'error' })
    }
  }

  let body
  if (state.status === 'error') {
    body = <ErrorState onRetry={refresh} />
  } else if (!result) {
    body = <LoadingSkeleton rows={6} />
  } else if (result.availability === 'UNAVAILABLE') {
    body = (
      <UnavailableState
        title={dataset === 'imported' ? MESSAGES.detailUnavailableForDataset : (props.unavailableTitle ?? MESSAGES.noDataInRange)}
      />
    )
  } else if (result.data.total === 0) {
    body =
      structuredActive || sensitiveActive ? (
        <EmptyState
          title="Seçilmiş filtrlərə uyğun nəticə yoxdur"
          action={
            <button type="button" className={toolbarBtn} onClick={resetFilters}>
              Filtrləri sıfırla
            </button>
          }
        />
      ) : (
        <EmptyState title="Bu interval üzrə qeyd yoxdur" />
      )
  } else {
    body = (
      <>
        <DataTable
          caption={props.caption}
          columns={columns}
          rows={result.data.rows}
          rowKey={props.rowKey}
          sort={sort}
          onSort={(key) => {
            const next = nextSort(sort, key, props.dateSortKeys)
            const isDefault = next.by === defaultSort && next.order === 'desc'
            setFilters({ sortBy: isDefault ? undefined : next.by, sortOrder: isDefault ? undefined : next.order })
          }}
          busy={busy}
        />
        <Pagination
          page={Math.min(pageNo, pageCount(result.data.total, pageSize))}
          pageSize={pageSize}
          total={result.data.total}
          onPage={(p) => setFilters({ page: p === 1 ? undefined : p })}
          onPageSize={(s) => setFilters({ pageSize: s === DEFAULT_PAGE_SIZE ? undefined : s })}
        />
      </>
    )
  }

  const exporting = exportState.status === 'running'
  const exportDisabled = exporting || !result || result.availability === 'UNAVAILABLE' || result.data.total === 0

  return (
    <>
      <div
        role="toolbar"
        aria-label={`${props.caption} — axtarış və filtrlər`}
        className="flex flex-wrap items-end gap-3 rounded-[var(--radius-card)] border border-border bg-card p-3"
      >
        {/* Page-level controls placed with the filters (e.g. the date range). */}
        {props.toolbarStart && <div className="flex flex-wrap items-center gap-2">{props.toolbarStart}</div>}
        {/* No searchPlaceholder → the page has no free-text search box. */}
        {props.searchPlaceholder && (
          <TextFilter
            label="Axtarış"
            value={search}
            placeholder={props.searchPlaceholder}
            width="w-[220px]"
            describedBy={fullPhone ? hintId : undefined}
            onChange={(v) => {
              setSearch(v)
              resetPage()
            }}
          />
        )}
        {fields.map((f) => {
          if (f.kind === 'select') {
            return (
              <SelectFilter
                key={f.param}
                label={f.label}
                value={params[f.param]}
                options={f.options}
                onChange={(v) => setFilters({ [f.param]: v })}
              />
            )
          }
          if (f.kind === 'dateRange') {
            const from = params[f.fromParam]
            const to = params[f.toParam]
            return (
              <fieldset key={f.fromParam} className="flex min-w-0 flex-col gap-1">
                <legend className="mb-1 text-caption text-text-secondary">{f.label}</legend>
                <div className="flex items-center gap-1">
                  <DateInput
                    label={`${f.label} — başlanğıc`}
                    value={from ?? null}
                    max={to ? addDays(to, -1) : undefined}
                    fallback={to ?? range.to}
                    onChange={(d) => setFilters({ [f.fromParam]: d })}
                    onClear={() => setFilters({ [f.fromParam]: undefined })}
                  />
                  <span aria-hidden="true" className="text-text-secondary">
                    –
                  </span>
                  <DateInput
                    label={`${f.label} — son`}
                    value={to ?? null}
                    min={from ? addDays(from, 1) : undefined}
                    fallback={from ?? range.to}
                    onChange={(d) => setFilters({ [f.toParam]: d })}
                    onClear={() => setFilters({ [f.toParam]: undefined })}
                  />
                </div>
              </fieldset>
            )
          }
          if (f.kind === 'id') {
            return (
              <IdFilter
                key={f.param}
                label={f.label}
                value={params[f.param]}
                placeholder={f.placeholder}
                onCommit={(v) => setFilters({ [f.param]: v }, { replace: true })}
              />
            )
          }
          return (
            <TextFilter
              key={f.name}
              label={f.label}
              value={sensitive[f.name] ?? ''}
              placeholder={f.placeholder}
              describedBy={f.name === 'phone' && fullPhone ? hintId : undefined}
              onChange={(v) => {
                setSensitive((s) => ({ ...s, [f.name]: v }))
                resetPage()
              }}
            />
          )
        })}
        {(structuredActive || sensitiveActive) && (
          <button type="button" className="h-10 px-2 text-body text-primary hover:underline" onClick={resetFilters}>
            Filtrləri sıfırla
          </button>
        )}
        {(canExport || props.renderActions) && (
          <div className="ml-auto flex items-center gap-2">
            {props.renderActions?.(request, !exportDisabled, result?.availability === 'UNAVAILABLE' ? undefined : result?.data.sums)}
            {canExport && (
              <button type="button" className={toolbarBtn} onClick={runExport} disabled={exportDisabled}>
                <Download size={16} aria-hidden="true" />
                {exporting ? `Hazırlanır… ${Math.round(exportState.progress * 100)}%` : 'Excel export'}
              </button>
            )}
          </div>
        )}
      </div>

      {fullPhone && (
        <p id={hintId} className="text-caption text-text-secondary">
          Telefon yalnız görünən rəqəmlərlə axtarılır (məs. 050 və ya son 2 rəqəm). Tam nömrə ilə axtarış yalnız səlahiyyətli backend vasitəsilə mümkündür.
        </p>
      )}
      {exporting && (
        <div className="flex items-center gap-3">
          <progress
            className="h-2 w-48 overflow-hidden rounded-full"
            max={100}
            value={Math.round(exportState.progress * 100)}
            aria-label="Excel export gedişatı"
          />
          <span className="text-caption text-text-secondary">Excel faylı hazırlanır…</span>
        </div>
      )}
      {exportState.status === 'limit' && (
        <Banner tone="warning">
          Nəticə sayı ({formatNumber(exportState.total)}) export limitini ({formatNumber(DETAIL_EXPORT_LIMIT)} sətir) aşır. Tarix intervalını
          kiçildin və ya filtr əlavə edin.
        </Banner>
      )}
      {exportState.status === 'error' && <Banner tone="error">Excel faylını yaratmaq mümkün olmadı. Yenidən cəhd edin.</Banner>}

      {body}

    </>
  )
}
