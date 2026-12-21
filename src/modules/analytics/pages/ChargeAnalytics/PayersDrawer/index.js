import { Download } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Banner, DataTable, EmptyState, ErrorState, LoadingSkeleton, Modal, Pagination, TextFilter, UnavailableState } from '../../../components'
import { downloadXlsx } from '../../../excel/download'
import { writeTableXlsx } from '../../../excel/workbook'
import { useDebouncedValue } from '../../../hooks/useDebouncedValue'
import { useServiceQuery } from '../../../hooks/useServiceQuery'
import { usePermission } from '../../../permissions'
import { ALL_PAID_SERVICES_LABEL, PAID_SERVICE_LABELS } from '../../../registry/autoReportMetrics'
import { CHARGE_METHODS } from '../../../registry/enums'
import { CHARGE_METHOD_LABELS, DATASET_LABELS } from '../../../registry/labels'
import { useAnalyticsService, useClock } from '../../../services/ServiceContext'
import { formatDisplayDateTime, formatDisplayRange } from '../../../utils/dates'
import { formatNumber } from '../../../utils/format'
import { pageCount } from '../../../utils/pagination'
import { DEFAULT_PAGE_SIZE } from '../../../utils/urlFilters'
import { DETAIL_EXPORT_LIMIT, nextSort } from '../../detail/detailModel'

const toolbarBtn =
  'inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card px-3 text-body text-text-primary hover:bg-neutral-bg disabled:opacity-50'

/** These columns start descending (newest / most first); User ID ascending. */
const DESC_FIRST = ['payments', 'firstPaidAt', 'lastPaidAt', ...CHARGE_METHODS]

/** Table and Excel columns in one list. One method only → its own column would repeat "Ödəniş sayı". */
const columnsOf = (part) => [
  { key: 'userId', header: 'User ID', width: 12, type: 'id', sortKey: 'userId', nowrap: true, value: (r) => r.userId },
  { key: 'phone', header: 'Mobil', width: 16, nowrap: true, value: (r) => r.phone },
  { key: 'payments', header: 'Ödəniş sayı', width: 12, sortKey: 'payments', align: 'right', value: (r) => r.payments, render: (r) => formatNumber(r.payments) },
  ...(CHARGE_METHODS.includes(part)
    ? []
    : CHARGE_METHODS.map((m) => ({ key: m, header: CHARGE_METHOD_LABELS[m], width: 24, sortKey: m, align: 'right', value: (r) => r[m], render: (r) => formatNumber(r[m]) }))),
  { key: 'first', header: 'İlk ödəniş', width: 20, type: 'datetime', sortKey: 'firstPaidAt', nowrap: true, value: (r) => r.firstPaidAt, render: (r) => formatDisplayDateTime(r.firstPaidAt) },
  { key: 'last', header: 'Son ödəniş', width: 20, type: 'datetime', sortKey: 'lastPaidAt', nowrap: true, value: (r) => r.lastPaidAt, render: (r) => formatDisplayDateTime(r.lastPaidAt) },
]

/**
 * Charge analitikası: the paying users behind a number of the users card (user, 21.12.2026) —
 * table, search, full phones, Excel export, like the other panels' lists. The total = the clicked
 * number. `drill` = { part, title, query: { dataset, from, to, service } }; search stays in state.
 */
export function PayersDrawer({ drill, onClose }) {
  const service = useAnalyticsService()
  const now = useClock()
  const canExport = usePermission('analytics.export')
  const { query, part, title } = drill
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim())
  const [sort, setSort] = useState({ by: 'lastPaidAt', order: 'desc' })
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [exportState, setExportState] = useState({ status: 'idle' })

  const request = useMemo(
    () => ({ ...query, part, search: debouncedSearch || undefined, sortBy: sort.by, sortOrder: sort.order }),
    [query, part, debouncedSearch, sort.by, sort.order],
  )
  const load = useMemo(() => () => service.getChargeMethodUsers({ ...request, page, pageSize }), [service, request, page, pageSize])
  const { state, refresh } = useServiceQuery(load)
  const result = state.status === 'success' ? state.data : state.status === 'loading' ? state.previous : undefined
  const columns = useMemo(() => columnsOf(part).map((c) => ({ ...c, render: c.render ?? c.value })), [part])
  const scope = query.service ? PAID_SERVICE_LABELS[query.service] : ALL_PAID_SERVICES_LABEL
  const period = formatDisplayRange(query.from, query.to)

  const runExport = async () => {
    setExportState({ status: 'running', progress: 0 })
    try {
      const all = await service.getChargeMethodUsers({ ...request, page: 1, pageSize: DETAIL_EXPORT_LIMIT + 1 })
      if (all.data.total > DETAIL_EXPORT_LIMIT) {
        setExportState({ status: 'limit', total: all.data.total })
        return
      }
      const bytes = await writeTableXlsx(
        {
          sheetName: 'Ödəniş edən istifadəçilər',
          columns: columns.map((c) => ({ header: c.header, width: c.width, type: c.type })),
          rows: all.data.rows.map((r) => columns.map((c) => c.value(r))),
        },
        [
          ['Hesabat', `Charge analitikası — ${title}`],
          ['Mənbə', DATASET_LABELS[query.dataset]],
          ['Tarix intervalı', period],
          ['Xidmət', scope],
          ['Axtarış', request.search ? 'Tətbiq edilib' : 'Yoxdur'],
          ['Sətir sayı', String(all.data.rows.length)],
          ['Export vaxtı', formatDisplayDateTime(now())],
          ['Qeyd', 'Yalnız uğurlu ödənişlər sayılır. Telefon nömrələri tam göstərilir.'],
        ],
        (progress) => setExportState({ status: 'running', progress }),
      )
      const slug = [query.service, part].filter(Boolean).join('_')
      downloadXlsx(bytes, `smsradar-odenis-eden-istifadeciler_${slug}_${query.from}_${query.to}.xlsx`)
      setExportState({ status: 'idle' })
    } catch {
      setExportState({ status: 'error' })
    }
  }

  let body
  if (state.status === 'error') body = <ErrorState onRetry={refresh} />
  else if (!result) body = <LoadingSkeleton rows={6} />
  else if (result.availability === 'UNAVAILABLE') body = <UnavailableState title="Seçilmiş parametrlər üzrə siyahı mövcud deyil" />
  else if (result.data.total === 0) body = <EmptyState title={search.trim() ? 'Axtarışa uyğun istifadəçi yoxdur' : 'Bu kateqoriyada istifadəçi yoxdur'} />
  else {
    body = (
      <>
        <DataTable
          caption={title}
          columns={columns}
          rows={result.data.rows}
          rowKey={(r) => r.userId}
          sort={sort}
          scrollKey={`${JSON.stringify(request)}|${page}|${pageSize}`}
          onSort={(key) => {
            setSort((s) => nextSort(s, key, DESC_FIRST))
            setPage(1)
          }}
          busy={state.status === 'loading'}
        />
        <Pagination
          page={Math.min(page, pageCount(result.data.total, pageSize))}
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
          {period} · {scope}
          {result && result.availability !== 'UNAVAILABLE' && (
            <>
              {' · '}
              <span data-testid="drill-total">{formatNumber(result.data.total)}</span> istifadəçi
            </>
          )}
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <TextFilter
            label="Axtarış (User ID və ya mobil)"
            value={search}
            placeholder="100003 / 0501234567"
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
            Nəticə sayı ({formatNumber(exportState.total)}) export limitini ({formatNumber(DETAIL_EXPORT_LIMIT)} sətir) aşır. Axtarışla siyahını daraldın.
          </Banner>
        )}
        {exportState.status === 'error' && <Banner tone="error">Excel faylını yaratmaq mümkün olmadı. Yenidən cəhd edin.</Banner>}
        {body}
      </div>
    </Modal>
  )
}
