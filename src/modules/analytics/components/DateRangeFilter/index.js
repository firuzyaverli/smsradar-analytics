import { Info } from 'lucide-react'
import { useId, useState } from 'react'
import { PRESET_TOOLTIPS } from '../../registry/labels'
import { DateInput } from '../DateInput'
import { datasetLast7, PRESET_LABELS, presetToday, resolveStandardPreset, STANDARD_PRESETS, toFields } from '../../utils/datePresets'
import { addDays, formatDisplayRange, isValidCalendarDate } from '../../utils/dates'

const TOOLTIP = {
  last7: PRESET_TOOLTIPS.last7,
  datasetLast7: PRESET_TOOLTIPS.datasetLast7,
}

/**
 * Date range picker. The fields start empty (empty "from" = data start, empty "to" = today);
 * a preset fills both, × clears one field, "Sıfırla" clears both. "Son tarix" is exclusive:
 * 01.12 shows data up to 30.11.
 */
export function DateRangeFilter({ dataset, selected, preset, actualToday, importedBounds, onChange, disabled }) {
  const id = useId()
  // Bu gün, Dünən, Son 7 gün, Cari ay; any other range is typed in the from/to fields.
  const presets = [...STANDARD_PRESETS, ...(dataset === 'imported' ? (['datasetLast7']) : [])]
  // The option the user picked, tied to the range it produced: two presets can give the same range
  // (e.g. on the 1st "Bu gün" = "Cari ay"). Any other change falls back to the matched preset.
  const [picked, setPicked] = useState(null)
  const keyOf = (r) => `${r.from ?? ''}|${r.to ?? ''}`
  const empty = !selected.from && !selected.to
  const shown = empty ? '' : picked && picked.key === keyOf(selected) ? picked.preset : (preset ?? 'custom')
  const tooltip = shown ? TOOLTIP[shown] : undefined

  const applyPreset = (p) => {
    if (p === '' || p === 'custom') return
    const r =
      p === 'datasetLast7' ? datasetLast7(importedBounds) : resolveStandardPreset(p, presetToday(dataset, actualToday))
    if (!r) return
    const fields = toFields(r) // "to" is exclusive: Bu gün = today → tomorrow
    setPicked({ preset: p, key: keyOf(fields) })
    onChange(fields)
  }

  const setBound = (which, value) => {
    if (value !== undefined && !isValidCalendarDate(value)) return
    setPicked(null)
    onChange({ ...selected, [which]: value })
  }
  const calendarFallback = selected.to ?? selected.from ?? importedBounds?.last ?? presetToday(dataset, actualToday)

  return (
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
            Tarix seçin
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
          label="Başlanğıc tarix"
          value={selected.from ?? null}
          max={selected.to ? addDays(selected.to, -1) : undefined}
          fallback={calendarFallback}
          disabled={disabled}
          onChange={(d) => setBound('from', d)}
          onClear={() => setBound('from', undefined)}
        />
        <span aria-hidden="true" className="text-text-secondary">
          –
        </span>
        <DateInput
          label="Son tarix"
          value={selected.to ?? null}
          min={selected.from ? addDays(selected.from, 1) : undefined}
          fallback={calendarFallback}
          disabled={disabled}
          onChange={(d) => setBound('to', d)}
          onClear={() => setBound('to', undefined)}
        />
      </div>
      {!empty && (
        <button
          type="button"
          className="h-10 px-2 text-body text-primary hover:underline disabled:opacity-60"
          aria-label="Tarixləri sıfırla"
          disabled={disabled}
          onClick={() => {
            setPicked(null)
            onChange({ from: undefined, to: undefined })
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
  )
}
