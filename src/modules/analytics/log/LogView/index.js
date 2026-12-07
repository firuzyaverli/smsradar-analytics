import { Download, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Banner, ErrorState, LoadingSkeleton, Modal } from '../../components'
import { downloadXlsx } from '../../excel/download'
import { useServiceQuery } from '../../hooks/useServiceQuery'
import { usePermission } from '../../permissions'
import { LOG_COLUMNS } from '../../registry/enums'
import { DATASET_LABELS, LOG_COLUMN_LABELS } from '../../registry/labels'
import { useAnalyticsService, useClock } from '../../services/ServiceContext'
import { formatDisplayDate, formatDisplayDateTime, todayIn } from '../../utils/dates'
import { formatNumber } from '../../utils/format'
import { buildLogMatrix, hasActiveColumn } from '../logModel'
import { writeLogXlsx } from '../logWorkbook'

const btn =
  'inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card px-3 text-body text-text-primary hover:bg-neutral-bg disabled:opacity-50'

/** Sub-column header colours of the user's sheet (Aktiv = blue, Hamısı = yellow). */
const COLUMN_HEAD = { ACTIVE: 'bg-[#dbe8f6]', ALL: 'bg-[#fff2cc]' }

/**
 * Log sheet: fixed category rows (the template is always shown), per day Aktiv | Hamısı.
 * Cells are filled by Set from the panels; each cell's tooltip shows the filters it came from.
 */
export function LogView({ dataset, refreshToken }) {
  const service = useAnalyticsService()
  const now = useClock()
  const canExport = usePermission('analytics.export')
  const load = useMemo(() => () => service.listLogCells(dataset), [service, dataset])
  const { state, refresh } = useServiceQuery(load, refreshToken)
  const today = todayIn(now())
  const matrix = useMemo(() => (state.status === 'success' ? buildLogMatrix(state.data, today) : null), [state, today])
  const [confirm, setConfirm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const exportLog = async () => {
    if (!matrix) return
    setBusy(true)
    setError(null)
    try {
      const bytes = await writeLogXlsx(matrix, [
        ['Hesabat', 'Log (Set)'],
        ['Mənbə', DATASET_LABELS[dataset]],
        ['Export vaxtı', formatDisplayDateTime(now())],
        ['Qeyd', 'Hər xana Set edildiyi anda panelin filtrlənmiş nəticəsinin sayıdır.'],
      ])
      downloadXlsx(bytes, `smsradar-log_${dataset}_${today}.xlsx`)
    } catch {
      setError('Excel faylını yaratmaq mümkün olmadı. Yenidən cəhd edin.')
    } finally {
      setBusy(false)
    }
  }

  const clearDay = async (date) => {
    setBusy(true)
    setError(null)
    try {
      await service.deleteLogCells({ dataset, date })
      setConfirm(null)
      refresh()
    } catch {
      setError('Silmək mümkün olmadı. Yenidən cəhd edin.')
    } finally {
      setBusy(false)
    }
  }

  if (state.status === 'error') return <ErrorState onRetry={refresh} />
  if (!matrix) return <LoadingSkeleton rows={8} />

  const filledDays = new Set(matrix.rows.flatMap((r) => r.days.flatMap((d, i) => (d.ACTIVE || d.ALL ? [matrix.dates[i]] : []))))
  const head = 'sticky border-b border-border bg-table-head'

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-caption text-text-secondary">
          {matrix.filled === 0
            ? 'Log boşdur — Siyahı tabında filtr seçib “Set” edin, dəyər seçdiyiniz xanaya yazılacaq.'
            : 'Xananın üzərinə gələndə dəyərin hansı filtrlə Set edildiyi görünür.'}
        </p>
        {canExport && (
          <button type="button" className={`${btn} ml-auto`} onClick={exportLog} disabled={busy || matrix.filled === 0}>
            <Download size={16} aria-hidden="true" />
            Excel export
          </button>
        )}
      </div>
      {error && <Banner tone="error">{error}</Banner>}

      <div
        className="relative max-h-[calc(100dvh-320px)] min-h-[240px] overflow-auto rounded-[var(--radius-card)] border border-border bg-card"
        tabIndex={0}
        role="region"
        aria-label="Log cədvəli (üfüqi sürüşdürmək olar)"
        data-testid="log-sheet"
      >
        <table className="border-separate border-spacing-0 text-table-cell">
          <caption className="sr-only">Log — kateqoriyalar üzrə günlük Aktiv və Hamısı dəyərləri</caption>
          <thead>
            <tr className="h-[44px]">
              <th
                scope="col"
                rowSpan={2}
                className={`${head} top-0 left-0 min-w-[220px] border-r px-3 text-left text-table-header text-error-text sm:min-w-[260px]`}
                style={{ zIndex: 'var(--z-table-intersection)' }}
              >
                Kateqoriyalar
              </th>
              {matrix.dates.map((d) => (
                <th
                  key={d}
                  scope="colgroup"
                  colSpan={LOG_COLUMNS.length}
                  className={`${head} top-0 border-r px-3 text-center text-table-header tabular-nums`}
                  style={{ zIndex: 'var(--z-table-header)' }}
                >
                  <span className="inline-flex items-center gap-1">
                    {formatDisplayDate(d)}
                    {filledDays.has(d) && (
                      <button
                        type="button"
                        aria-label={`${formatDisplayDate(d)} gününü təmizlə`}
                        className="inline-flex size-6 items-center justify-center rounded text-text-secondary hover:bg-card hover:text-error-text"
                        onClick={() => setConfirm(d)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                </th>
              ))}
            </tr>
            <tr className="h-[36px]">
              {matrix.dates.flatMap((d) =>
                LOG_COLUMNS.map((c) => (
                  <th
                    key={`${d}-${c}`}
                    scope="col"
                    className={`${head} top-[44px] w-[112px] min-w-[112px] px-3 text-center text-table-header text-text-primary ${COLUMN_HEAD[c]} ${c === 'ALL' ? 'border-r' : ''}`}
                    style={{ zIndex: 'var(--z-table-header)' }}
                  >
                    {LOG_COLUMN_LABELS[c]}
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((r) => (
              <tr key={r.category} className="h-[40px]" data-category={r.category}>
                <th
                  scope="row"
                  className="sticky left-0 border-r border-b border-border bg-card px-3 text-left font-normal whitespace-nowrap"
                  style={{ zIndex: 'var(--z-first-column)' }}
                >
                  {r.label}
                </th>
                {r.days.flatMap((day, i) =>
                  LOG_COLUMNS.map((c) => {
                    const cell = day[c]
                    // Single-field rows have only Hamısı; their Aktiv cell is closed.
                    if (c === 'ACTIVE' && !hasActiveColumn(r.category)) {
                      return (
                        <td key={`${matrix.dates[i]}-${c}`} data-closed="" title="Bu sətir bir sahədir — yalnız Hamısı" className="border-b border-border px-3 text-right text-text-secondary/50">
                          <span aria-hidden="true">—</span>
                          <span className="sr-only">Tətbiq olunmur</span>
                        </td>
                      )
                    }
                    return (
                      <td
                        key={`${matrix.dates[i]}-${c}`}
                        title={cell ? `${cell.filters} · Set: ${formatDisplayDateTime(cell.savedAt)}` : undefined}
                        className={`border-b border-border px-3 text-right tabular-nums ${c === 'ALL' ? 'border-r' : ''}`}
                      >
                        {cell ? formatNumber(cell.value) : ''}
                      </td>
                    )
                  }),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {confirm !== null && (
        <Modal
          title="Günü təmizləmək?"
          size="md"
          onClose={() => setConfirm(null)}
          closable={!busy}
          footer={
            <>
              <button type="button" className={btn} onClick={() => setConfirm(null)} disabled={busy}>
                Ləğv et
              </button>
              <button
                type="button"
                className="inline-flex h-10 items-center rounded-[var(--radius-control)] bg-error-text px-4 text-body text-white disabled:opacity-50"
                onClick={() => void clearDay(confirm)}
                disabled={busy}
              >
                Təmizlə
              </button>
            </>
          }
        >
          <p className="text-body">{formatDisplayDate(confirm)} gününün bütün Log dəyərləri silinəcək.</p>
        </Modal>
      )}
    </>
  )
}
