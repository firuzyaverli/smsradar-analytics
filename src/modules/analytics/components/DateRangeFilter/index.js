import { Info } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { PRESET_TOOLTIPS } from '../../registry/labels'
import { DateInput } from '../DateInput'
import { useDatePair } from './useDatePair'
import { datasetLast7, PRESET_LABELS, presetToday, resolveStandardPreset, STANDARD_PRESETS } from '../../utils/datePresets'
import { formatDisplayDate, formatDisplayRange, isValidCalendarDate } from '../../utils/dates'

const TOOLTIP = {
  last7: PRESET_TOOLTIPS.last7,
  datasetLast7: PRESET_TOOLTIPS.datasetLast7,
}

/**
 * Date range picker. The fields start empty (empty "from" = data start, empty "to" = today);
 * a preset fills both, × clears one field, "Sıfırla" clears both. "Son tarix" is the last included
 * day; one day = the same date in both fields. The two dates are checked as a pair after either
 * changes (useDatePair), and no date is after today (user, 14.12.2026): what the fields show is what
 * is applied, or an error says which range still applies.
 * `onError(message | null)`: the parent shows the error itself (a toolbar, where a message under the
 * filter would move the filters next to it — 17.12.2026); otherwise it is shown under the filter.
 * `applied` = the range in effect: a date that was not chosen shows the applied one, muted and without
 * ×, instead of an empty field over a filtered page (user, 21.12.2026). It is not written into the URL.
 */
export function DateRangeFilter({ dataset, selected, applied, preset, actualToday, importedBounds, onChange, onError, disabled }) {
  const id = useId()
  // Bu gün, Dünən, Son 7 gün, Cari ay; any other range is typed in the from/to fields.
  const presets = [...STANDARD_PRESETS, ...(dataset === 'imported' ? (['datasetLast7']) : [])]
  // The option the user picked, tied to the range it produced: two presets can give the same range
  // (e.g. on the 1st "Bu gün" = "Cari ay"). Any other change falls back to the matched preset.
  const [picked, setPicked] = useState(null)
  // A field with an invalid date: its message, shown under the whole filter with the range the
  // results still belong to (the cards are not changed by an invalid date — bug 12).
  const [errors, setErrors] = useState({ from: null, to: null })
  // A preset or Sıfırla rewrites both fields: remounting the inputs drops any typed (invalid) text
  // and its error, even when the new value equals the old one.
  const [fieldsKey, setFieldsKey] = useState(0)
  const pair = useDatePair(selected, (next) => onChange(next))
  const resetFields = () => {
    setFieldsKey((k) => k + 1)
    setErrors({ from: null, to: null })
    pair.reset()
  }
  const invalid = errors.from ?? errors.to ?? pair.error
  const message = invalid
    ? `${invalid}. Nəticələr dəyişməyib — hələ ${
        selected.from || selected.to
          ? `${selected.from ? formatDisplayDate(selected.from) : 'əvvəldən'} – ${selected.to ? formatDisplayDate(selected.to) : 'bu günə qədər'} intervalına`
          : 'bütün dövrə'
      } aiddir.`
    : null
  const errorRef = useRef(onError)
  useEffect(() => {
    errorRef.current = onError
  })
  useEffect(() => {
    errorRef.current?.(message)
  }, [message])
  const keyOf = (r) => `${r.from ?? ''}|${r.to ?? ''}`
  const empty = !selected.from && !selected.to
  const shown = empty ? '' : picked && picked.key === keyOf(selected) ? picked.preset : (preset ?? 'custom')
  const tooltip = shown ? TOOLTIP[shown] : undefined

  const applyPreset = (p) => {
    if (p === '' || p === 'custom') return
    const r =
      p === 'datasetLast7' ? datasetLast7(importedBounds) : resolveStandardPreset(p, presetToday(dataset, actualToday))
    if (!r) return
    const fields = { from: r.from, to: r.to }
    setPicked({ preset: p, key: keyOf(fields) })
    resetFields()
    onChange(fields)
  }

  const setBound = (which, value) => {
    if (value !== undefined && !isValidCalendarDate(value)) return
    setPicked(null)
    pair.set(which, value)
  }
  // no day after today exists: neither date may be later
  const today = presetToday(dataset, actualToday)
  const calendarFallback = selected.to ?? selected.from ?? importedBounds?.last ?? presetToday(dataset, actualToday)

  return (
    <div className="flex flex-col gap-1">
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Tarix intervalı">
      <label className="sr-only" htmlFor={`${id}-preset`}>
        Tarix seçimi
      </label>
      <div className="flex items-center gap-1">
        <select
          id={`${id}-preset`}
          value={shown}
          disabled={disabled}
          title={tooltip}
          aria-describedby={tooltip ? `${id}-tip` : undefined}
          onChange={(e) => applyPreset(e.target.value)}
          className="h-10 rounded-[var(--radius-control)] border border-border bg-card px-3 text-body disabled:opacity-60"
        >
          {/* Placeholders: displayed, never selectable. */}
          <option value="" disabled hidden>
            {applied ? 'Bütün dövr' : 'Tarix seçin'}
          </option>
          {shown === 'custom' && (
            <option value="custom" disabled hidden>
              {PRESET_LABELS.custom}
            </option>
          )}
          {presets.map((p) => (
            <option key={p} value={p} disabled={p === 'datasetLast7' && !importedBounds} title={TOOLTIP[p]}>
              {PRESET_LABELS[p]}
            </option>
          ))}
        </select>
        {tooltip && (
          <span className="text-text-secondary" title={tooltip}>
            <Info size={16} aria-hidden="true" />
            <span id={`${id}-tip`} className="sr-only">
              {tooltip}
            </span>
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <DateInput
          key={'from-' + fieldsKey}
          label="Başlanğıc tarix"
          value={pair.shown.from ?? applied?.from ?? null}
          isDefault={!pair.shown.from}
          max={today}
          fallback={calendarFallback}
          disabled={disabled}
          onChange={(d) => setBound('from', d)}
          onClear={() => setBound('from', undefined)}
          onInvalid={(m) => setErrors((e) => (e.from === m ? e : { ...e, from: m }))}
        />
        <span aria-hidden="true" className="text-text-secondary">
          –
        </span>
        <DateInput
          key={'to-' + fieldsKey}
          label="Son tarix"
          value={pair.shown.to ?? applied?.to ?? null}
          isDefault={!pair.shown.to}
          max={today}
          fallback={calendarFallback}
          disabled={disabled}
          onChange={(d) => setBound('to', d)}
          onClear={() => setBound('to', undefined)}
          onInvalid={(m) => setErrors((e) => (e.to === m ? e : { ...e, to: m }))}
        />
      </div>
      {/* In a toolbar the button keeps its place while hidden: the filters after it never move. */}
      {(!empty || invalid || onError) && (
        <button
          type="button"
          className="h-10 px-2 text-body text-primary hover:underline disabled:opacity-60"
          aria-label="Tarixləri sıfırla"
          style={empty && !invalid ? { visibility: 'hidden' } : undefined}
          disabled={disabled}
          onClick={() => {
            setPicked(null)
            resetFields()
            if (!empty) onChange({ from: undefined, to: undefined })
          }}
        >
          Sıfırla
        </button>
      )}
      {dataset === 'imported' && importedBounds && (
        <span className="text-caption text-text-secondary">
          Dataset: {formatDisplayRange(importedBounds.first, importedBounds.last)}
        </span>
      )}
    </div>
      {message && !onError && (
        // w-0 + min-w-full: the message wraps inside the filter's width and never widens it — the
        // refresh button next to the filter stays where it is (user, 14.12.2026)
        <p role="alert" className="w-0 min-w-full text-caption text-error-text" data-range-error>
          {message}
        </p>
      )}
    </div>
  )
}
