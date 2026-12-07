import { CalendarDays, X } from 'lucide-react'
import { useCallback, useId, useRef, useState } from 'react'
import { parseDisplayDate } from '../../utils/calendar'
import { formatDisplayDate } from '../../utils/dates'
import { Calendar } from '../Calendar'

/**
 * DD.MM.YYYY date field (spec §4) — replaces the native date input, whose display format
 * follows the browser locale. Typed text is applied on Enter/blur only when valid and in range.
 */
export function DateInput({ label, value, onChange, min, max, fallback, disabled, onClear }) {
  const id = useId()
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState(null)
  const [open, setOpen] = useState(false)
  const buttonRef = useRef(null)

  const commit = () => {
    if (draft === null) return
    if (onClear && draft.trim() === '') {
      setDraft(null)
      setError(null)
      if (value) onClear()
      return
    }
    const parsed = parseDisplayDate(draft)
    if (!parsed) {
      setError('Tarix GG.AA.İİİİ formatında olmalıdır')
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
            setDraft(e.target.value)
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
          className="h-full w-[108px] rounded-l-[var(--radius-control)] bg-transparent pl-3 text-body outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-primary"
        />
        {onClear && value && (
          <button
            type="button"
            disabled={disabled}
            aria-label={`${label} — təmizlə`}
            onClick={() => {
              setDraft(null)
              setError(null)
              onClear()
            }}
            className="inline-flex h-full items-center pl-1 text-text-secondary hover:text-text-primary"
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
      {error && (
        <p id={`${id}-error`} role="alert" className="absolute left-0 top-full mt-1 whitespace-nowrap text-caption text-error-text">
          {error}
        </p>
      )}
      {open && <Calendar value={value} fallback={fallback} min={min} max={max} label={label} onSelect={select} onClose={close} />}
    </div>
  )
}
