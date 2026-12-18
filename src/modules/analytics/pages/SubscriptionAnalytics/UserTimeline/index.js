import { useMemo } from 'react'
import { EmptyState, ErrorState, LoadingSkeleton, UnavailableState } from '../../../components'
import { useServiceQuery } from '../../../hooks/useServiceQuery'
import { ACCESS_STATUS_LABELS, BILLING_STATUS_LABELS, lifecycleTextsOf } from '../../../registry/lifecycleMetrics'
import { CHARGE_STATUS_LABELS, ERROR_CODE_LABELS, SERVICE_LABELS } from '../../../registry/labels'
import { useAnalyticsService } from '../../../services/ServiceContext'
import { formatDisplayDate, liveMomentLabel } from '../../../utils/dates'
import { countOrDash, endReasonText, formatDuration, formatInstant } from '../model'

const msBetween = (a, b) => (a && b ? new Date(b).getTime() - new Date(a).getTime() : null)

/**
 * Info view of one row (Phase D) — a user (Premium / İmtahan) or a car / license subscription:
 * lifecycle summary, activity periods with the pauses between them and charge attempts — all up
 * to the as-of cutoff (later events excluded). The open period's length is "Cari fasiləsiz dövr"
 * itself — one number, one rounding (bug 7).
 */
export function UserTimeline({ query, rowId }) {
  const service = useAnalyticsService()
  const texts = lifecycleTextsOf(query.service)
  const load = useMemo(() => () => service.getUserSubscriptionTimeline({ ...query, rowId }), [service, query, rowId])
  const { state, refresh } = useServiceQuery(load)

  if (state.status === 'error') return <ErrorState onRetry={refresh} />
  if (state.status !== 'success') return <LoadingSkeleton rows={5} />
  const res = state.data
  if (res.availability === 'UNAVAILABLE') return <UnavailableState title="Tarixçə mövcud deyil" />
  if (!res.data) return <EmptyState title={texts.unit === 'SUBSCRIPTION' ? 'Abunəlik tapılmadı' : 'İstifadəçi tapılmadı'} />

  const { lifecycle: l, periods, pauses, charges } = res.data
  const summary = [
    ...(texts.unit === 'SUBSCRIPTION' ? [['Abunəlik', l.subscriptionDisplay], ['Abunəlik ID', l.subscriptionId], ['User ID', l.userId]] : []),
    ['Mobil', l.phone],
    ['Xidmət', SERVICE_LABELS[l.service]],
    ['Vəziyyət tarixi', liveMomentLabel(query.asOf, res.generatedAt, service.isLive) ?? `${formatDisplayDate(query.asOf)} günün sonu`],
    ['Seqment', texts.segments[l.lifecycleSegment]],
    ['Çıxış statusu', ACCESS_STATUS_LABELS[l.accessStatus]],
    ['Ödəniş statusu', BILLING_STATUS_LABELS[l.billingStatus] ?? l.billingStatus],
    [texts.created, formatInstant(l.registeredAt)],
    ['Dövr sayı', countOrDash(l.subscriptionPeriodCount)],
    ['İlk aktivləşmə', formatInstant(l.firstActivatedAt)],
    ['Son dayanma', formatInstant(l.lastDeactivatedAt)],
    ['Son dayanmanın səbəbi', endReasonText(l.lastDeactivationReason, l.service)],
    ['Cari fasiləsiz dövr', formatDuration(l.currentActiveDurationMs)],
    ['Ümumi aktiv müddət', formatDuration(l.totalActiveDurationMs)],
    ['Qayıdış təsdiqlənib', l.hasConfirmedReactivation ? 'Bəli' : 'Xeyr'],
    ['Uğurlu ödəniş sayı', String(l.successfulChargeCount)],
  ]

  return (
    <div className="flex flex-col gap-5" data-testid="user-timeline">
      <section aria-label="Xülasə">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          {summary.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-border py-1.5">
              <dt className="text-caption text-text-secondary">{k}</dt>
              <dd className="text-right text-body text-text-primary">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="tl-periods">
        <h3 id="tl-periods" className="mb-2 text-section-title text-text-primary">
          Aktivlik dövrləri
        </h3>
        {periods.length === 0 ? (
          <p className="text-body text-text-secondary">Müşahidə olunan aktivlik dövrü yoxdur.</p>
        ) : (
          <ol className="flex flex-col gap-2">
            {periods.map((p, i) => (
              <li key={p.periodId} className="flex flex-col gap-2">
                <div className="rounded-[var(--radius-control)] border border-border p-3" data-period={i + 1}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-body font-semibold text-text-primary">
                      {i + 1}. {formatInstant(p.startedAt)} — {p.endedAt ? formatInstant(p.endedAt) : 'davam edir'}
                    </span>
                    <span className="text-caption text-text-secondary">
                      {p.endedAt ? formatDuration(msBetween(p.startedAt, p.endedAt)) : `${formatDuration(l.currentActiveDurationMs)} (indiyədək)`}
                    </span>
                  </div>
                  {(p.endedAt || p.intervals.some((x) => x.grace)) && (
                    <p className="text-caption text-text-secondary">
                      {p.endedAt ? `Dayanma səbəbi: ${endReasonText(p.endReason, l.service)}` : ''}
                      {p.intervals.some((x) => x.grace) ? `${p.endedAt ? ' · ' : ''}Güzəşt müddəti daxildir` : ''}
                    </p>
                  )}
                </div>
                {pauses[i] && (
                  <p className="pl-3 text-caption text-text-secondary" data-pause={i + 1}>
                    Fasilə: {formatDuration(msBetween(pauses[i].from, pauses[i].to))}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="tl-charges">
        <h3 id="tl-charges" className="mb-2 text-section-title text-text-primary">
          Ödəniş cəhdləri ({charges.length})
        </h3>
        {charges.length === 0 ? (
          <p className="text-body text-text-secondary">Ödəniş cəhdi yoxdur.</p>
        ) : (
          <div className="max-h-[320px] overflow-auto rounded-[var(--radius-card)] border border-border">
            <table className="w-full border-separate border-spacing-0 text-table-cell">
              <caption className="sr-only">Ödəniş cəhdləri</caption>
              <thead>
                <tr>
                  {['Tarix', 'Status', 'Səbəb'].map((h) => (
                    <th key={h} scope="col" className="sticky top-0 border-b border-border bg-table-head px-3 py-2 text-left text-table-header">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...charges].reverse().map((c) => (
                  <tr key={c.transactionId}>
                    <td className="border-b border-border px-3 py-1.5 whitespace-nowrap">{formatInstant(c.chargedAt)}</td>
                    <td className="border-b border-border px-3 py-1.5">{CHARGE_STATUS_LABELS[c.status] ?? c.status}</td>
                    <td className="border-b border-border px-3 py-1.5">{c.errorCode ? (ERROR_CODE_LABELS[c.errorCode] ?? c.errorCode) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

