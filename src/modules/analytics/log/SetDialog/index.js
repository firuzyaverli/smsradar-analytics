import { useMemo, useState } from 'react'
import { Banner, ErrorState, Modal } from '../../components'
import { useServiceQuery } from '../../hooks/useServiceQuery'
import { LOG_CATEGORY_LABELS, LOG_COLUMN_LABELS } from '../../registry/labels'
import { useAnalyticsService, useClock } from '../../services/ServiceContext'
import { formatDisplayDate } from '../../utils/dates'
import { formatNumber } from '../../utils/format'
import { logCell } from '../logModel'

const btn = 'inline-flex h-10 items-center rounded-[var(--radius-control)] px-4 text-body disabled:opacity-50'

const USERS = 'istifadəçi'
/** Log rows that count something other than users: the unit and why it is not the list's number. */
const SET_UNITS = {
  VEHICLES: ['avtomobil abunəliyi', 'bir istifadəçinin bir neçə avtomobili ola bilər'],
  DRIVING_LICENSES: ['vəsiqə abunəliyi', 'bir istifadəçinin bir neçə vəsiqəsi ola bilər'],
  CHANCE: ['loto şansı', 'bir istifadəçinin bir neçə şansı ola bilər'],
  AUTO_REPORT_AZN3: ['satılan hesabat', 'bir istifadəçi bir neçə hesabat ala bilər'],
  AUTO_REPORT_AZN6: ['satılan hesabat', 'bir istifadəçi bir neçə hesabat ala bilər'],
}

/**
 * Set: writes the filtered count of a panel into one cell of the Log sheet —
 * category (row) × `date` (the filter's "to") × Aktiv / Hamısı column.
 * The cell comes only from the panel's filters (`target`); with no matching row there is nothing to Set.
 * `loadCount` → { value, users }: the number written (its unit = SET_UNITS) and the users of the list.
 * When they count different things both are shown (user, 21.12.2026: "Say" was 13 598 over a list of 9 307).
 */
export function SetDialog({
  dataset,
  date,
  filters,
  loadCount,
  target,
  problem,
  onClose,
  onSaved,
}

) {
  const service = useAnalyticsService()
  const now = useClock()
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)

  const count = useServiceQuery(loadCount)
  const loadCells = useMemo(() => () => service.listLogCells(dataset), [service, dataset])
  const cells = useServiceQuery(loadCells)
  const previous =
    cells.state.status === 'success' && target
      ? cells.state.data.find((c) => c.category === target.category && c.date === date && c.column === target.column)
      : undefined
  const ready = count.state.status === 'success' && target !== null && !saving

  const [unit, why] = (target && SET_UNITS[target.category]) || [USERS]
  const shown = (key) => (count.state.status === 'success' ? formatNumber(count.state.data[key]) : count.state.status === 'error' ? '—' : '…')

  const save = async () => {
    if (count.state.status !== 'success' || !target) return
    setSaving(true)
    setSaveError(false)
    try {
      await service.saveLogCell(logCell({ dataset, target, date, value: count.state.data.value, filters, savedAt: now() }))
      onSaved(target)
    } catch {
      setSaveError(true)
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Set — nəticəni Log-a yaz"
      onClose={onClose}
      closable={!saving}
      size="md"
      footer={
        <>
          <button type="button" className={`${btn} border border-border bg-card text-text-primary hover:bg-neutral-bg`} onClick={onClose} disabled={saving}>
            Ləğv et
          </button>
          <button type="button" className={`${btn} bg-primary text-white hover:bg-primary-hover`} onClick={save} disabled={!ready}>
            {saving ? 'Yazılır…' : 'Set et'}
          </button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <dl className="grid grid-cols-[110px_1fr] items-baseline gap-x-3 gap-y-2 text-body">
          <dt className="text-text-secondary">Filtrlər</dt>
          <dd>{filters}</dd>
          {why && (
            <>
              <dt className="text-text-secondary">Siyahıda</dt>
              <dd className="tabular-nums" data-testid="set-users">
                {shown('users')} {USERS}
              </dd>
            </>
          )}
          <dt className="text-text-secondary">{target ? 'Yazılacaq say' : 'Siyahıda'}</dt>
          <dd>
            <span className="text-[20px] font-semibold tabular-nums" data-testid="set-value">
              {shown('value')}
            </span>{' '}
            {unit}
            {why && <span className="block text-caption text-text-secondary">Siyahının sayından fərqlənə bilər: {why}.</span>}
          </dd>
          <dt className="text-text-secondary">Gün</dt>
          <dd className="font-semibold tabular-nums">{formatDisplayDate(date)}</dd>
          {target && (
            <>
              <dt className="text-text-secondary">Log xanası</dt>
              <dd className="font-semibold" data-testid="set-target">
                {LOG_CATEGORY_LABELS[target.category]} — {LOG_COLUMN_LABELS[target.column]}
              </dd>
            </>
          )}
        </dl>
        {count.state.status === 'error' && <ErrorState onRetry={count.refresh} />}

        {!target && (
          <Banner tone="warning">
            Bu filtrlər Log-da heç bir sətrə uyğun gəlmir. {problem}
          </Banner>
        )}

        {previous && (
          <Banner tone="warning">
            Bu xanada artıq {formatNumber(previous.value)} var ({previous.filters}) — yenisi ilə əvəz ediləcək.
          </Banner>
        )}
        {saveError && <Banner tone="error">Yadda saxlamaq mümkün olmadı. Yenidən cəhd edin.</Banner>}
      </form>
    </Modal>
  )
}
