import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { addMonths, MONTH_NAMES, monthGrid, weekdayIndex } from '../../utils/calendar'
import { addDays, formatDisplayDate } from '../../utils/dates'

const WEEKDAYS = ['B.e.', 'Ç.a.', 'Ç.', 'C.a.', 'C.', 'Ş.', 'B.']
const WEEKDAY_NAMES = ['Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə', 'Bazar']

/** Keyboard-accessible month grid (WAI-ARIA date picker dialog pattern). */
export function Calendar({ value, fallback, min, max, label, onSelect, onClose }) {
  const [focused, setFocused] = useState(value ?? fallback)
  const gridRef = useRef(null)
  const rootRef = useRef(null)
  const month = focused.slice(0, 7)
  const [year, monthNo] = month.split('-').map(Number)
  const isDisabled = (d) => (min !== undefined && d < min) || (max !== undefined && d > max)

  useEffect(() => {
    gridRef.current?.querySelector(`[data-date="${focused}"]`)?.focus()
  }, [focused])

  useEffect(() => {
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.parentElement?.contains(e.target)) onClose()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])

  const onKeyDown = (e) => {
    const moves = {
      ArrowLeft: () => addDays(focused, -1),
      ArrowRight: () => addDays(focused, 1),
      ArrowUp: () => addDays(focused, -7),
      ArrowDown: () => addDays(focused, 7),
      Home: () => addDays(focused, -weekdayIndex(focused)),
      End: () => addDays(focused, 6 - weekdayIndex(focused)),
      PageUp: () => addMonths(focused, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(focused, e.shiftKey ? 12 : 1),
    }
    const move = moves[e.key]
    if (move) {
      e.preventDefault()
      setFocused(move())
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
  }

  const days = monthGrid(focused)
  const weeks = Array.from({ length: 6 }, (_, w) => days.slice(w * 7, w * 7 + 7))
  const titleId = `${label.replace(/\s+/g, '-')}-calendar-title`

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className="absolute left-0 top-full mt-1 w-[288px] rounded-[var(--radius-card)] border border-border bg-card p-3 shadow-lg"
      style={{ zIndex: 'var(--z-dropdown)' }}
      onKeyDown={onKeyDown}
    >
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          aria-label="Əvvəlki ay"
          onClick={() => setFocused(addMonths(focused, -1))}
          className="inline-flex size-8 items-center justify-center rounded-[var(--radius-control)] hover:bg-neutral-bg"
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <span id={titleId} className="text-body font-semibold" aria-live="polite">
          {MONTH_NAMES[monthNo - 1]} {year}
        </span>
        <button
          type="button"
          aria-label="Növbəti ay"
          onClick={() => setFocused(addMonths(focused, 1))}
          className="inline-flex size-8 items-center justify-center rounded-[var(--radius-control)] hover:bg-neutral-bg"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </div>
      <table ref={gridRef} role="grid" aria-labelledby={titleId} className="w-full border-collapse text-center">
        <thead>
          <tr>
            {WEEKDAYS.map((w, i) => (
              <th key={w} scope="col" abbr={WEEKDAY_NAMES[i]} className="pb-1 text-caption font-medium text-text-secondary">
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((d) => {
                const outside = !d.startsWith(month)
                const selected = d === value
                const disabled = isDisabled(d)
                return (
                  <td key={d} className="p-0.5">
                    <button
                      type="button"
                      data-date={d}
                      tabIndex={d === focused ? 0 : -1}
                      aria-selected={selected}
                      aria-disabled={disabled || undefined}
                      aria-label={formatDisplayDate(d)}
                      onClick={() => !disabled && onSelect(d)}
                      className={[
                        'inline-flex size-9 items-center justify-center rounded-[var(--radius-control)] text-body',
                        selected ? 'bg-primary text-white' : 'hover:bg-neutral-bg',
                        outside && !selected ? 'text-text-secondary/60' : '',
                        disabled ? 'cursor-not-allowed opacity-40 hover:bg-transparent' : '',
                      ].join(' ')}
                    >
                      {Number(d.slice(8))}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
