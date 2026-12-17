import { Download } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Banner, DataTable, EmptyState, ErrorState, LoadingSkeleton, Modal, Pagination, TextFilter, UnavailableState } from '../../../components'
import { downloadXlsx } from '../../../excel/download'
import { writeTableXlsx } from '../../../excel/workbook'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useServiceQuery } from '../../../hooks/useServiceQuery'
import { usePermission } from '../../../permissions'
import { AUTO_REPORT_TITLE } from '../../../registry/autoReportMetrics'
import { AUTO_REPORT_PACKAGE_LABELS, AUTO_REPORT_STATUS_LABELS } from '../../../registry/labels'
import { AUTO_REPORT_EXPORT_LIMIT } from '../../../services/autoReport/service'
import { useAnalyticsService, useClock } from '../../../services/ServiceContext'
import { formatDisplayDate } from '../../../utils/dates'
import { formatNumber } from '../../../utils/format'
import { pageCount } from '../../../utils/pagination'
import { DEFAULT_PAGE_SIZE } from '../../../utils/urlFilters'
import {
  AUTO_REPORT_ATTEMPT_EXPORT_COLUMNS,
  AUTO_REPORT_USER_EXPORT_COLUMNS,
  autoReportDrillKind,
  autoReportDrillParams,
  autoReportDrillTitle,
  autoReportExportFileName,
  autoReportExportInfo,
  autoReportModeLabel,
} from '../autoReportModel'
import { formatInstant } from '../model'

const toolbarBtn =
  'inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card px-3 text-body text-text-primary hover:bg-neutral-bg disabled:opacity-50'

/** Date columns start descending (newest first); the rest ascending. */
const DATE_SORT_KEYS = ['attemptedAt', 'registeredAt', 'firstSoldAt', 'lastSoldAt', 'lastAttemptAt']
/** Counts start descending too (most reports first). */
const DESC_FIRST = [...DATE_SORT_KEYS, 'sold', 'failed']

const ATTEMPT_COLUMNS = [
  { key: 'tx', header: 'Tranzaksiya ID', sortKey: 'transactionId', nowrap: true, render: (r) => r.transactionId },
  { key: 'at', header: 'Tarix', sortKey: 'attemptedAt', nowrap: true, render: (r) => formatInstant(r.attemptedAt) },
  { key: 'userId', header: 'User ID', sortKey: 'userId', nowrap: true, render: (r) => r.userId },
  { key: 'phone', header: 'Mobil', nowrap: true, render: (r) => r.phone },
  { key: 'package', header: 'Paket', nowrap: true, render: (r) => AUTO_REPORT_PACKAGE_LABELS[r.package] ?? r.package },
  { key: 'plate', header: 'Avtomobil', nowrap: true, render: (r) => r.plate },
  { key: 'status', header: 'Status', nowrap: true, render: (r) => AUTO_REPORT_STATUS_LABELS[r.status] ?? r.status },
  { key: 'reason', header: 'Səbəb', render: (r) => r.errorMessage ?? '—' },
]

const USER_COLUMNS = [
  { key: 'userId', header: 'User ID', sortKey: 'userId', nowrap: true, render: (r) => r.userId },
  { key: 'phone', header: 'Mobil', nowrap: true, render: (r) => r.phone },
  { key: 'registeredAt', header: 'Qeydiyyat', sortKey: 'registeredAt', nowrap: true, render: (r) => formatInstant(r.registeredAt) },
  { key: 'sold', header: 'Alınan hesabat', sortKey: 'sold', align: 'right', render: (r) => formatNumber(r.sold) },
  { key: 'azn', header: '3 AZN / 6 AZN', align: 'right', nowrap: true, render: (r) => `${formatNumber(r.soldAzn3)} / ${formatNumber(r.soldAzn6)}` },
  { key: 'failed', header: 'Uğursuz cəhd', sortKey: 'failed', align: 'right', render: (r) => formatNumber(r.failed) },
  { key: 'first', header: 'İlk alış', sortKey: 'firstSoldAt', nowrap: true, render: (r) => formatInstant(r.firstSoldAt) },
  { key: 'last', header: 'Son alış', sortKey: 'lastSoldAt', nowrap: true, render: (r) => formatInstant(r.lastSoldAt) },
  { key: 'lastAttempt', header: 'Son cəhd', sortKey: 'lastAttemptAt', nowrap: true, render: (r) => formatInstant(r.lastAttemptAt) },
]

/**
 * Drill-down drawer of the Avto hesabat tab: the payment attempts (or, for the user cards, the
 * users) behind a number — through the same predicate as the count, so the total always equals
 * the number that was clicked. Search stays in component state, never in the URL.
 */
export function AutoReportDrawer({ drill, onClose }) {
  const service = useAnalyticsService()
  const now = useClock()
  const canExport = usePermission('analytics.export')
  const { query } = drill
  const byUser = autoReportDrillKind(drill) === 'USER'
  const noun = byUser ? 'istifadəçi' : 'cəhd'
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim())
  const [sort, setSort] = useState(byUser ? { by: 'userId', order: 'asc' } : { by: 'attemptedAt', order: 'desc' })
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [exportState, setExportState] = useState({ status: 'idle' })

  const request = useMemo(
    () => ({
      dataset: query.dataset,
      asOf: query.asOf,
      ...autoReportDrillParams(drill),
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      sort: { key: sort.by, dir: sort.order },
    }),
    [query, drill, debouncedSearch, sort.by, sort.order],
  )
  const load = useMemo(() => () => service.getAutoReportRows({ ...request, limit: pageSize, offset: (page - 1) * pageSize }), [service, request, page, pageSize])
  const { state, refresh } = useServiceQuery(load)
  const result = state.status === 'success' ? state.data : state.status === 'loading' ? state.previous : undefined

  const title = autoReportDrillTitle(drill)
  const period = autoReportModeLabel(drill)
  const context = [AUTO_REPORT_TITLE, `${formatDisplayDate(query.asOf)} vəziyyəti`, ...(period ? [period] : [])].join(' · ')
  const exportColumns = byUser ? AUTO_REPORT_USER_EXPORT_COLUMNS : AUTO_REPORT_ATTEMPT_EXPORT_COLUMNS

  const runExport = async () => {
    setExportState({ status: 'running', progress: 0 })
    try {
      const all = await service.getAutoReportRows({ ...request, limit: AUTO_REPORT_EXPORT_LIMIT + 1, offset: 0 })
      if (all.data.total > AUTO_REPORT_EXPORT_LIMIT) {
        setExportState({ status: 'limit', total: all.data.total })
        return
      }
      const bytes = await writeTableXlsx(
        {
          sheetName: AUTO_REPORT_TITLE,
          columns: exportColumns.map((c) => ({ header: c.header, width: c.width, type: c.type })),
          rows: all.data.rows.map((r) => exportColumns.map((c) => c.value(r) ?? '')),
        },
        autoReportExportInfo({ query, drill, search: request.search, rowCount: all.data.rows.length, exportedAt: now() }),
        (progress) => setExportState({ status: 'running', progress }),
      )
      downloadXlsx(bytes, autoReportExportFileName(query, drill))
      setExportState({ status: 'idle' })
    } catch {
      setExportState({ status: 'error' })
    }
  }

  let body
  if (state.status === 'error') body = <ErrorState onRetry={refresh} />
  else if (!result) body = <LoadingSkeleton rows={6} />
  else if (result.availability === 'UNAVAILABLE') body = <UnavailableState title="Seçilmiş parametrlər üzrə siyahı mövcud deyil" />
  else if (result.data.total === 0) body = <EmptyState title={search.trim() ? `Axtarışa uyğun ${noun} yoxdur` : `Bu kateqoriyada ${noun} yoxdur`} />
  else {
    const pages = pageCount(result.data.total, pageSize)
    body = (
      <>
        <DataTable
          caption={title}
          columns={byUser ? USER_COLUMNS : ATTEMPT_COLUMNS}
          rows={result.data.rows}
          rowKey={(r) => r.rowId}
          sort={sort}
          scrollKey={`${JSON.stringify(request)}|${page}|${pageSize}`}
          onSort={(key) => {
            setSort((s) => (s.by === key ? { by: key, order: s.order === 'asc' ? 'desc' : 'asc' } : { by: key, order: DESC_FIRST.includes(key) ? 'desc' : 'asc' }))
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
              <span data-testid="drill-total">{formatNumber(result.data.total)}</span> {noun}
            </>
          )}
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <TextFilter
            label={byUser ? 'Axtarış (User ID və ya mobil)' : 'Axtarış (User ID, mobil, maşın nömrəsi və ya tranzaksiya)'}
            value={search}
            placeholder={byUser ? '100003 / 0501234567' : '100003 / 0501234567 / 77-RB'}
            width="w-[260px]"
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
            Nəticə sayı ({formatNumber(exportState.total)}) export limitini ({formatNumber(AUTO_REPORT_EXPORT_LIMIT)} sətir) aşır. Axtarışla siyahını daraldın.
          </Banner>
        )}
        {exportState.status === 'error' && <Banner tone="error">Excel faylını yaratmaq mümkün olmadı. Yenidən cəhd edin.</Banner>}
        {body}
      </div>
    </Modal>
  )
}
