import { CalendarDays, X } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { parseDisplayDate } from '../../utils/calendar'
import { formatDisplayDate } from '../../utils/dates'
import { Calendar } from '../Calendar'

/**
 * Typed digits get their dots (user, 12.12.2026): `10122026` → `10.12.2026`, `1012` → `10.12`.
 * Only text whose dots already sit where the mask puts them is reshaped: `1.2.2026` or a pasted
 * `2026-12-10` is left as typed.
 */
export function maskDateInput(text) {
  if (!/^(\d*|\d{2}\.\d*|\d{2}\.\d{2}\.\d*)$/.test(text)) return text
  const d = text.replace(/\D/g, '').slice(0, 8)
  if (d.length <= 2) return text.endsWith('.') && d.length === 2 ? `${d}.` : d
  if (d.length <= 4) return `${d.slice(0, 2)}.${d.slice(2)}${text.endsWith('.') && d.length === 4 ? '.' : ''}`
  return `${d.slice(0, 2)}.${d.slice(2, 4)}.${d.slice(4)}`
}

/**
 * DD.MM.YYYY date field (spec §4) — replaces the native date input, whose display format
 * follows the browser locale. Typed text is applied on Enter/blur only when valid and in range.
 * `onInvalid(message | null)`: the parent shows the error itself (DateRangeFilter, bug 12);
 * otherwise it is shown under the field, wrapped to its width: the field never gets wider and the
 * message never covers anything (17.12.2026). × (with `onClear`) also clears typed text that is not a date yet; its place is kept
 * while the field is empty, so the width never changes.
 * `isDefault`: the value is the applied default, not a chosen date — muted, nothing to clear.
 */
export function DateInput({ label, value, isDefault = false, onChange, min, max, fallback, disabled, onClear, onInvalid }) {
  const id = useId()
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(false)
  // The value was set from outside (a preset, the URL, a reset): typed text and its error are stale.
  const [shownValue, setShownValue] = useState(value)
  if (shownValue !== value) {
    setShownValue(value)
    setDraft(null)
    setError(null)
  }
  const buttonRef = useRef(null)
  const invalidRef = useRef(onInvalid)
  useEffect(() => {
    invalidRef.current = onInvalid
  })
  useEffect(() => {
    invalidRef.current?.(error)
  }, [error])

  const commit = () => {
    if (draft === null) return
    if (onClear && draft.trim() === '') {
      setDraft(null)
      setError(null)
      if (value && !isDefault) onClear()
      return
    }
    const parsed = parseDisplayDate(draft)
    if (!parsed) {
      // the right shape but no such day (31.02.2026, 32.01.2026) is not a format error (user, 14.12.2026)
      setError(/^\s*\d{1,2}[./-]\d{1,2}[./-]\d{4}\s*$/.test(draft) ? 'Belə tarix yoxdur' : 'Tarix GG.AA.İİİİ formatında olmalıdır')
      return
    }
    if (min && parsed < min) {
      setError(`Tarix ${formatDisplayDate(min)}-dən əvvəl ola bilməz`)
      return
    }
    if (max && parsed > max) {
      setError(`Tarix ${formatDisplayDate(max)}-dən sonra ola bilməz`)
      return
    }
    setDraft(null)
    setError(null)
    if (parsed !== value) onChange(parsed)
  }

  const close = useCallback(() => {
    setOpen(false)
    buttonRef.current?.focus()
  }, [])

  const select = (d) => {
    setDraft(null)
    setError(null)
    setOpen(false)
    buttonRef.current?.focus()
    if (d !== value) onChange(d)
  }

  const shown = draft ?? (value ? formatDisplayDate(value) : '')
  const clearable = Boolean(draft || (value && !isDefault))

  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div
        className={`flex h-10 items-center rounded-[var(--radius-control)] border bg-card ${
          error ? 'border-danger' : 'border-border'
        } ${disabled ? 'opacity-60' : ''}`}
      >
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="GG.AA.İİİİ"
          value={shown}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            setDraft(maskDateInput(e.target.value))
            setError(null)
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
            if (e.key === 'Escape') {
              setDraft(null)
              setError(null)
            }
          }}
          data-default={isDefault && value && draft === null ? '' : undefined}
          className="h-full w-[108px] rounded-l-[var(--radius-control)] bg-transparent pl-3 text-body outline-none data-default:text-text-secondary focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-primary"
        />
        {onClear && !clearable && <span className="w-5" aria-hidden="true" />}
        {onClear && clearable && (
          <button
            type="button"
            disabled={disabled}
            aria-label={`${label} — təmizlə`}
            onClick={() => {
              setDraft(null)
              setError(null)
              onClear()
            }}
            className="inline-flex h-full w-5 items-center pl-1 text-text-secondary hover:text-text-primary"
          >
            <X size={16} aria-hidden="true" />
          </button>
        )}
        <button
          ref={buttonRef}
          type="button"
          disabled={disabled}
          aria-label={`${label} — təqvimi aç`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="inline-flex h-full items-center px-2 text-text-secondary hover:text-text-primary"
        >
          <CalendarDays size={18} aria-hidden="true" />
        </button>
      </div>
      {error && !onInvalid && (
        <p
          id={`${id}-error`}
          role="alert"
          className="mt-1 w-0 min-w-full text-caption text-error-text"
        >
          {error}
        </p>
      )}
      {open && <Calendar value={value} fallback={fallback} min={min} max={max} label={label} onSelect={select} onClose={close} />}
    </div>
  )
}
