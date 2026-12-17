import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useId } from 'react'
import { formatNumber } from '../../utils/format'
import { pageCount, pageWindow } from '../../utils/pagination'
import { PAGE_SIZES } from '../../utils/urlFilters'

/** Pagination (spec §12): 10/20/50/100 per page; "1–20 / 1 234" range text. */
export function Pagination({ page, pageSize, total, onPage, onPageSize }) {
  const sizeId = useId()
  const pages = pageCount(total, pageSize)
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1
  const last = Math.min(total, page * pageSize)
  const btn =
    'inline-flex h-9 min-w-9 items-center justify-center rounded-[var(--radius-control)] border border-border bg-card px-2 text-body hover:bg-neutral-bg disabled:opacity-40 disabled:hover:bg-card'

  return (
    <nav aria-label="Səhifələr" className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 text-body text-text-secondary">
        <span aria-live="polite">
          {formatNumber(first)}–{formatNumber(last)} / {formatNumber(total)}
        </span>
        <label htmlFor={sizeId} className="flex items-center gap-2">
          Səhifədə
          <select
            id={sizeId}
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            className="h-9 rounded-[var(--radius-control)] border border-border bg-card px-2 text-body text-text-primary"
          >
            {PAGE_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex items-center gap-1">
        <button type="button" className={btn} onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Əvvəlki səhifə">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        {pageWindow(page, pages).map((p, i) =>
          p === null ? (
            <span key={`gap-${i}`} className="px-1 text-text-secondary" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              className={`${btn} ${p === page ? 'border-primary bg-primary text-white hover:bg-primary-hover' : ''}`}
              onClick={() => onPage(p)}
              aria-current={p === page ? 'page' : undefined}
              aria-label={`Səhifə ${formatNumber(p)}`}
            >
              {/* grouped like every number: 10 491 (user, 14.12.2026) */}
              {formatNumber(p)}
            </button>
          ),
        )}
        <button type="button" className={btn} onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Növbəti səhifə">
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  )
}
