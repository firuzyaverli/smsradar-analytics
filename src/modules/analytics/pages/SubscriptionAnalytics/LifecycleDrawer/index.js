import { ArrowLeft, Download } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Banner, DataTable, EmptyState, ErrorState, LoadingSkeleton, Modal, Pagination, TextFilter, UnavailableState } from '../../../components'
import { downloadXlsx } from '../../../excel/download'
import { writeTableXlsx } from '../../../excel/workbook'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useServiceQuery } from '../../../hooks/useServiceQuery'
import { usePermission } from '../../../permissions'
import { lifecycleTextsOf } from '../../../registry/lifecycleMetrics'
import { SERVICE_LABELS } from '../../../registry/labels'
import { LIFECYCLE_EXPORT_LIMIT } from '../../../services/lifecycle/service'
import { useAnalyticsService, useClock } from '../../../services/ServiceContext'
import { formatDisplayDate } from '../../../utils/dates'
import { formatNumber } from '../../../utils/format'
import { pageCount } from '../../../utils/pagination'
import { DEFAULT_PAGE_SIZE } from '../../../utils/urlFilters'
import { UserTimeline } from '../UserTimeline'
import {
  countOrDash,
  drillParams,
  drillTitleOf,
  endReasonText,
  formatInstant,
  lifecycleExportColumns,
  lifecycleExportFileName,
  lifecycleExportInfo,
  modeLabelOf,
} from '../model'

const toolbarBtn =
  'inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card px-3 text-body text-text-primary hover:bg-neutral-bg disabled:opacity-50'

/** Date columns start descending (newest first); the rest ascending. */
const DATE_SORT_KEYS = ['registeredAt', 'firstActivatedAt', 'lastActivatedAt', 'lastDeactivatedAt']

/**
 * Drill-down drawer (Phase D): the rows behind a card or a chart category — users (Premium /
 * İmtahan) or car / license subscriptions — through the same predicate as the count, so its
 * total always equals the number that was clicked. Search stays in component state, never in
 * the URL.
 */
export function LifecycleDrawer({ drill, onClose }) {
  const service = useAnalyticsService()
  const now = useClock()
  const canExport = usePermission('analytics.export')
  const { query } = drill
  const texts = lifecycleTextsOf(query.service)
  const bySubscription = texts.unit === 'SUBSCRIPTION'
  const exportColumns = lifecycleExportColumns(query.service)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim())
  const [sort, setSort] = useState({ by: 'userId', order: 'asc' })
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [opened, setOpened] = useState(null)
  const [exportState, setExportState] = useState({ status: 'idle' })

  const request = useMemo(
    () => ({
      ...query,
      ...drillParams(drill),
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      sort: { key: sort.by, dir: sort.order },
    }),
    [query, drill, debouncedSearch, sort.by, sort.order],
  )
  const load = useMemo(
    () => () => service.getLifecycleUsers({ ...request, limit: pageSize, offset: (page - 1) * pageSize }),
    [service, request, page, pageSize],
  )
  const { state, refresh } = useServiceQuery(load)
  const result = state.status === 'success' ? state.data : state.status === 'loading' ? state.previous : undefined

  const title = drillTitleOf(drill)
  const mode = drill.mode ? modeLabelOf(drill.chartId, drill.mode) : null
  const context = [SERVICE_LABELS[query.service], `${formatDisplayDate(query.asOf)} vəziyyəti`, ...(mode ? [mode] : [])].join(' · ')

  const runExport = async () => {
    setExportState({ status: 'running', progress: 0 })
    try {
      const all = await service.getLifecycleUsers({ ...request, limit: LIFECYCLE_EXPORT_LIMIT + 1, offset: 0 })
      if (all.data.total > LIFECYCLE_EXPORT_LIMIT) {
        setExportState({ status: 'limit', total: all.data.total })
        return
      }
      const bytes = await writeTableXlsx(
        {
          sheetName: 'Abunəlik analitikası',
          columns: exportColumns.map((c) => ({ header: c.header, width: c.width, type: c.type })),
          rows: all.data.rows.map((r) => exportColumns.map((c) => c.value(r) ?? '')),
        },
        lifecycleExportInfo({ query, drill, search: request.search, rowCount: all.data.rows.length, exportedAt: now() }),
        (progress) => setExportState({ status: 'running', progress }),
      )
      downloadXlsx(bytes, lifecycleExportFileName(query, drill))
      setExportState({ status: 'idle' })
    } catch {
      setExportState({ status: 'error' })
    }
  }

  if (opened) {
    return (
      <Modal title={bySubscription ? `${opened.subscriptionDisplay} · İstifadəçi ${opened.userId}` : `İstifadəçi ${opened.userId}`} onClose={() => setOpened(null)} placement="right" size="xl">
        <button type="button" className={`${toolbarBtn} mb-4`} onClick={() => setOpened(null)}>
          <ArrowLeft size={16} aria-hidden="true" /> Siyahıya qayıt
        </button>
        <UserTimeline query={query} rowId={opened.rowId} />
      </Modal>
    )
  }

  const columns = [
    ...(bySubscription
      ? [
          { key: 'subscription', header: 'Abunəlik', nowrap: true, render: (r) => r.subscriptionDisplay },
          { key: 'created', header: texts.created, sortKey: 'registeredAt', nowrap: true, render: (r) => formatInstant(r.registeredAt) },
        ]
      : []),
    { key: 'userId', header: 'User ID', sortKey: 'userId', nowrap: true, render: (r) => r.userId },
    { key: 'phone', header: 'Mobil', nowrap: true, render: (r) => r.phone },
    // Premium / İmtahan rows are users: when they registered (every list, e.g. "Qeydiyyatdan keçən").
    ...(bySubscription ? [] : [{ key: 'registered', header: texts.created, sortKey: 'registeredAt', nowrap: true, render: (r) => formatInstant(r.registeredAt) }]),
    { key: 'segment', header: 'Seqment', nowrap: true, render: (r) => texts.segments[r.lifecycleSegment] },
    { key: 'periods', header: 'Dövr sayı', sortKey: 'observedPeriodCount', align: 'right', render: (r) => countOrDash(r.subscriptionPeriodCount) },
    { key: 'first', header: 'İlk aktivləşmə', sortKey: 'firstActivatedAt', nowrap: true, render: (r) => formatInstant(r.firstActivatedAt) },
    { key: 'last', header: 'Son aktivləşmə', sortKey: 'lastActivatedAt', nowrap: true, render: (r) => formatInstant(r.lastActivatedAt) },
    { key: 'stop', header: 'Son dayanma', sortKey: 'lastDeactivatedAt', nowrap: true, render: (r) => formatInstant(r.lastDeactivatedAt) },
    { key: 'reason', header: 'Səbəb', nowrap: true, render: (r) => endReasonText(r.lastDeactivationReason, r.service) },
    {
      key: 'info',
      header: 'Info',
      render: (r) => (
        <button type="button" onClick={() => setOpened(r)} className="text-primary underline-offset-2 hover:underline" aria-label={`${bySubscription ? r.subscriptionDisplay : r.userId}: abunəlik tarixçəsi`}>
          Info
        </button>
      ),
    },
  ]

  let body
  if (state.status === 'error') body = <ErrorState onRetry={refresh} />
  else if (!result) body = <LoadingSkeleton rows={6} />
  else if (result.availability === 'UNAVAILABLE') body = <UnavailableState title="Seçilmiş parametrlər üzrə siyahı mövcud deyil" />
  else if (result.data.total === 0) body = <EmptyState title={search.trim() ? `Axtarışa uyğun ${texts.noun} yoxdur` : `Bu kateqoriyada ${texts.noun} yoxdur`} />
  else {
    const pages = pageCount(result.data.total, pageSize)
    body = (
      <>
        <DataTable
          caption={title}
          columns={columns}
          rows={result.data.rows}
          rowKey={(r) => r.rowId}
          sort={sort}
          scrollKey={`${JSON.stringify(request)}|${page}|${pageSize}`}
          onSort={(key) => {
            setSort((s) => (s.by === key ? { by: key, order: s.order === 'asc' ? 'desc' : 'asc' } : { by: key, order: DATE_SORT_KEYS.includes(key) ? 'desc' : 'asc' }))
            setPage(1)
          }}
          busy={state.status === 'loading'}
        />
        <Pagination
          page={Math.min(page, pages)}
          pageSize={pageSize}
          total={result.data.total}
          onPage={setPage}
          onPageSize={(s) => {
            setPageSize(s)
            setPage(1)
          }}
        />
      </>
    )
  }

  const exporting = exportState.status === 'running'
  const exportDisabled = exporting || !result || result.availability === 'UNAVAILABLE' || result.data.total === 0

  return (
    <Modal title={title} onClose={onClose} placement="right" size="xl">
      <div className="flex flex-col gap-3">
        <p className="text-caption text-text-secondary">
          {context}
          {result && result.availability !== 'UNAVAILABLE' && (
            <>
              {' · '}
              <span data-testid="drill-total">{formatNumber(result.data.total)}</span> {texts.noun}
            </>
          )}
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <TextFilter
            label={bySubscription ? 'Axtarış (User ID, mobil və ya nömrə)' : 'Axtarış (User ID və ya mobil)'}
            value={search}
            placeholder={bySubscription ? '100003 / 0501234567 / 77-RB' : '100010 / 0501234567'}
            width="w-[240px]"
            onChange={(v) => {
              setSearch(v)
              setPage(1)
            }}
          />
          {canExport && (
            <button type="button" className={toolbarBtn} onClick={runExport} disabled={exportDisabled}>
              <Download size={16} aria-hidden="true" />
              {exporting ? `Hazırlanır… ${Math.round(exportState.progress * 100)}%` : 'Excel export'}
            </button>
          )}
        </div>
        {exportState.status === 'limit' && (
          <Banner tone="warning">
            Nəticə sayı ({formatNumber(exportState.total)}) export limitini ({formatNumber(LIFECYCLE_EXPORT_LIMIT)} sətir) aşır. Axtarış və ya
            populyasiya ilə siyahını daraldın.
          </Banner>
        )}
        {exportState.status === 'error' && <Banner tone="error">Excel faylını yaratmaq mümkün olmadı. Yenidən cəhd edin.</Banner>}
        {body}
      </div>
    </Modal>
  )
}
