import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'

/**
 * Read-only analytics table (spec §12): sticky header inside its own scroll container,
 * sortable headers (aria-sort). `scrollKey` names what the rows are (page, page size, sort, filters):
 * when it changes the scroll container goes back to the top, so a new page starts at its first row.
 */
export function DataTable({ caption, columns, rows, rowKey, sort, onSort, busy = false, scrollKey }) {
  const scrollRef = useRef(null)
  const shownKey = useRef(scrollKey)
  useLayoutEffect(() => {
    if (shownKey.current === scrollKey) return
    shownKey.current = scrollKey
    if (scrollRef.current) scrollRef.current.scrollTop = 0
  })
  const head = 'sticky top-0 border-b border-border bg-table-head px-3 text-table-header whitespace-nowrap'
  return (
    <div
      ref={scrollRef}
      className="relative max-h-[calc(100dvh-320px)] min-h-[200px] overflow-auto rounded-[var(--radius-card)] border border-border bg-card"
      role="region"
      aria-label={`${caption} (üfüqi sürüşdürmək olar)`}
      tabIndex={0}
      data-testid="detail-table"
    >
      <table className={`w-full border-separate border-spacing-0 text-table-cell transition-opacity ${busy ? 'opacity-60' : ''}`} aria-busy={busy}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="h-[50px]">
            {columns.map((c) => {
              const active = c.sortKey !== undefined && c.sortKey === sort.by
              const ariaSort = active ? (sort.order === 'asc' ? 'ascending' : 'descending') : c.sortKey ? 'none' : undefined
              const Icon = !active ? ArrowUpDown : sort.order === 'asc' ? ArrowUp : ArrowDown
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={ariaSort}
                  className={`${head} ${c.align === 'right' ? 'text-right' : 'text-left'}`}
                  style={{ zIndex: 'var(--z-table-header)' }}
                >
                  {c.sortKey ? (
                    <button
                      type="button"
                      onClick={() => c.sortKey && onSort(c.sortKey)}
                      className={`-mx-1 inline-flex items-center gap-1 rounded px-1 py-1 hover:bg-neutral-bg ${active ? 'text-text-primary' : ''}`}
                    >
                      {c.header}
                      <Icon size={14} aria-hidden="true" className={active ? '' : 'opacity-50'} />
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="h-[50px] hover:bg-neutral-bg/60" data-row={rowKey(row)}>
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={`border-b border-border px-3 ${c.align === 'right' ? 'text-right tabular-nums' : 'text-left'} ${c.nowrap ? 'whitespace-nowrap' : ''}`}
                >
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
