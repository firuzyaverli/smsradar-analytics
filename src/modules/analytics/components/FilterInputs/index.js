import { useEffect, useId, useRef, useState } from 'react'

const control =
  'h-10 rounded-[var(--radius-control)] border border-border bg-card px-2 text-body text-text-primary placeholder:text-text-secondary/70'

export function SelectFilter({
  label,
  value,
  options,
  onChange,
  allLabel = 'Hamısı',
}

) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-caption text-text-secondary">
        {label}
      </label>
      <select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} className={`${control} min-w-[140px]`}>
        <option value="">{allLabel}</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Plain text input whose value lives in component state (sensitive search: phone, DQN, free text). */
export function TextFilter({
  label,
  value,
  placeholder,
  onChange,
  width = 'w-[170px]',
  describedBy,
}

) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-caption text-text-secondary">
        {label}
      </label>
      <input
        id={id}
        type="search"
        autoComplete="off"
        spellCheck={false}
        value={value}
        placeholder={placeholder}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
        className={`${control} ${width}`}
      />
    </div>
  )
}

const ID_RE = /^[A-Za-z0-9-]{1,40}$/

/**
 * Exact-ID filter backed by the URL. Typing edits a local draft; a valid draft is committed
 * after a short pause (or Enter). External URL changes (back/forward, reset) replace the draft.
 * `numeric`: digits only (NV ID, User ID, Subscription ID — user, 12.12.2026); other characters are not typed in.
 */
export function IdFilter({
  label,
  value,
  placeholder,
  onCommit,
  numeric = false,
}

) {
  const id = useId()
  const errorId = useId()
  const [draft, setDraft] = useState(value ?? '')
  const [synced, setSynced] = useState(value)
  if (synced !== value) {
    setSynced(value)
    setDraft(value ?? '')
  }
  const commitRef = useRef(onCommit)
  useEffect(() => {
    commitRef.current = onCommit
  })
  const trimmed = draft.trim()
  const invalid = trimmed !== '' && !ID_RE.test(trimmed)

  useEffect(() => {
    if (invalid || trimmed === (value ?? '')) return
    const t = setTimeout(() => commitRef.current(trimmed || undefined), 400)
    return () => clearTimeout(t)
  }, [trimmed, invalid, value])

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-caption text-text-secondary">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode={numeric ? 'numeric' : 'text'}
        autoComplete="off"
        spellCheck={false}
        value={draft}
        placeholder={placeholder}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        onChange={(e) => setDraft(numeric ? e.target.value.replace(/\D/g, '') : e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !invalid) onCommit(trimmed || undefined)
        }}
        className={`${control} w-[140px] ${invalid ? 'border-error-text' : ''}`}
      />
      {invalid && (
        <span id={errorId} className="text-caption text-error-text">
          Yalnız hərf, rəqəm və “-”
        </span>
      )}
    </div>
  )
}
