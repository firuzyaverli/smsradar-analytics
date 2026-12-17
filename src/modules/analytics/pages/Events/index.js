import { CircleCheck, CircleMinus } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { StatusLabel } from '../../components'
import { useUrlFilters } from '../../hooks/useUrlFilters'
import { isOneOf, SERVICES } from '../../registry/enums'
import { EVENT_GROUP_LABELS, EVENT_INITIATOR_LABELS, EVENT_TYPE_LABELS, SERVICE_LABELS, serviceStatusLabel } from '../../registry/labels'
import { useAnalyticsService } from '../../services/ServiceContext'
import { EVENT_SORT_KEYS } from '../../services/types'
import { DetailList } from '../detail'
import { asEnum, optionsOf } from '../detail/detailModel'
import { DateTime } from '../detail/format'
import { PageScaffold } from '../PageScaffold'

/**
 * Abunəlik hadisələri: the status changes behind the Ümumi panel "Aktivləşən abunəliklər" and
 * "Deaktiv olan abunəliklər" cards (user, 12.12.2026: each card opens its own list, and the list
 * count equals the card). Aktivləşən = a non-Aktiv → Aktiv change; Deaktiv olan = Aktiv → non-Aktiv
 * (by the user, an admin, or the balance running out). Not in the menu — opened from the cards.
 */
const GROUPS = ['activation', 'deactivation']
const DEFAULT_GROUP = 'activation'

const phoneDigits = (phone) => (phone ?? '').replace(/\D/g, '')

/**
 * Each tab offers only its own event types and initiators (user, 13.12.2026) — no option that
 * always gives 0: Aktivləşən = Aktivləşdi / Yenidən aktivləşdi by the user or an admin;
 * Deaktiv olan = Deaktiv edildi / Balans bitdi / Ləğv edildi by the user, an admin or the system (the balance ran out).
 */
export const GROUP_FILTERS = {
  activation: { eventTypes: ['SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION_REACTIVATED'], initiators: ['USER', 'ADMIN'] },
  deactivation: { eventTypes: ['SUBSCRIPTION_DEACTIVATED', 'SUBSCRIPTION_EXPIRED', 'SUBSCRIPTION_CANCELLED'], initiators: ['USER', 'ADMIN', 'SYSTEM'] },
}

const fieldsOf = (group) => [
  { kind: 'select', param: 'service', label: 'Xidmət', options: optionsOf(SERVICES, SERVICE_LABELS) },
  { kind: 'select', param: 'eventType', label: 'Hadisə', options: optionsOf(GROUP_FILTERS[group].eventTypes, EVENT_TYPE_LABELS) },
  { kind: 'select', param: 'initiatedBy', label: 'Kim', options: optionsOf(GROUP_FILTERS[group].initiators, EVENT_INITIATOR_LABELS) },
  { kind: 'id', numeric: true, param: 'subscriptionId', label: 'Subscription ID', placeholder: '48210' },
  { kind: 'id', numeric: true, param: 'userId', label: 'User ID', placeholder: '104821' },
  { kind: 'sensitive', name: 'phone', label: 'Mobil', placeholder: '0501234567' },
]

/**
 * Statuses are named as every page names them for the service (serviceStatusLabel): Deaktiv / Ləğv
 * edilib = one deleted status — Avtomobillər / Vəsiqələr "Silinən" (the subscription is deleted),
 * Premium / İmtahan "Deaktiv" (user, 13–14.12.2026).
 */
const statusCell = (e, status) => <StatusLabel status={status} service={e.service} />
export const statusText = (e, status) => serviceStatusLabel(e.service, status)

const COLUMNS = [
  { key: 'occurredAt', header: 'Tarix', sortKey: 'occurredAt', nowrap: true, render: (e) => <DateTime iso={e.occurredAt} /> },
  { key: 'service', header: 'Xidmət', sortKey: 'service', nowrap: true, render: (e) => SERVICE_LABELS[e.service] },
  { key: 'subscriptionId', header: 'Subscription ID', sortKey: 'subscriptionId', nowrap: true, render: (e) => e.subscriptionId },
  { key: 'userId', header: 'User ID', sortKey: 'userId', nowrap: true, render: (e) => e.userId },
  { key: 'phone', header: 'Mobil', nowrap: true, render: (e) => phoneDigits(e.phone) },
  { key: 'eventType', header: 'Hadisə', nowrap: true, render: (e) => EVENT_TYPE_LABELS[e.eventType] },
  { key: 'previousStatus', header: 'Əvvəlki status', nowrap: true, render: (e) => (e.previousStatus ? statusCell(e, e.previousStatus) : '—') },
  { key: 'status', header: 'Yeni status', sortKey: 'status', nowrap: true, render: (e) => statusCell(e, e.status) },
  { key: 'initiatedBy', header: 'Kim', nowrap: true, render: (e) => EVENT_INITIATOR_LABELS[e.initiatedBy] },
]

const exportOf = (group) => ({
  title: `${EVENT_GROUP_LABELS[group]} abunəliklər`,
  slug: group === 'activation' ? 'aktivlesen-abunelikler' : 'deaktiv-olan-abunelikler',
  columns: [
    { header: 'Tarix', width: 20, type: 'datetime', value: (e) => e.occurredAt },
    { header: 'Xidmət', width: 14, value: (e) => SERVICE_LABELS[e.service] },
    { header: 'Subscription ID', width: 16, type: 'id', value: (e) => e.subscriptionId },
    { header: 'User ID', width: 12, type: 'id', value: (e) => e.userId },
    { header: 'Mobil', width: 16, value: (e) => phoneDigits(e.phone) },
    { header: 'Hadisə', width: 18, value: (e) => EVENT_TYPE_LABELS[e.eventType] },
    { header: 'Əvvəlki status', width: 16, value: (e) => (e.previousStatus ? statusText(e, e.previousStatus) : null) },
    { header: 'Yeni status', width: 16, value: (e) => statusText(e, e.status) },
    { header: 'Kim', width: 14, value: (e) => EVENT_INITIATOR_LABELS[e.initiatedBy] },
  ],
})

const NOTES = {
  activation: 'Aktivləşən = statusu Aktiv olmayan abunəliyin Aktiv olması (ilk aktivləşmə və yenidən aktivləşmə). Hər keçid ayrıca sayılır.',
  deactivation:
    'Deaktiv olan = Aktiv abunəliyin Aktiv olmayan statusa keçməsi: istifadəçi və ya admin deaktiv edib, yaxud balans bitib (Balans yoxdur). Hər keçid ayrıca sayılır. Avtomobillər və Vəsiqələr: deaktiv edilən abunəlik silinir — Yeni status "Silinən"; Premium və İmtahan — "Deaktiv". Balans yoxdur statusunda ikən silinən maşın Aktiv-dən çıxmır, ona görə burada yoxdur; Abunəliklər səhifəsində "Silinən" sayına "Balans yoxdur ikən" kimi daxildir. Balans bitəndə (Aktiv → Balans yoxdur) maşın silinmir, amma burada sayılır.',
}

const ICONS = { activation: CircleCheck, deactivation: CircleMinus }

export function EventsPage() {
  return (
    <PageScaffold page="events" title="Abunəlik hadisələri">
      {(ctx) => <EventsContent {...ctx} />}
    </PageScaffold>
  )
}

function EventsContent(ctx) {
  const service = useAnalyticsService()
  const { filters, setFilters } = useUrlFilters('events')
  const group = isOneOf(GROUPS, filters.eventGroup) ? filters.eventGroup : DEFAULT_GROUP

  const load = useCallback(
    (r) => {
      const g = asEnum(GROUPS, r.params.eventGroup) ?? DEFAULT_GROUP
      return service.getSubscriptionEvents({
        dataset: r.dataset,
        from: r.from,
        to: r.to,
        page: r.page,
        pageSize: r.pageSize,
        sortBy: r.sortBy,
        sortOrder: r.sortOrder,
        search: r.search,
        phone: r.sensitive.phone,
        eventGroup: g,
        service: asEnum(SERVICES, r.params.service),
        // an option of the other tab (an old link) is ignored, never a silent 0
        eventType: asEnum(GROUP_FILTERS[g].eventTypes, r.params.eventType),
        initiatedBy: asEnum(GROUP_FILTERS[g].initiators, r.params.initiatedBy),
        subscriptionId: r.params.subscriptionId,
        userId: r.params.userId,
      })
    },
    [service],
  )

  const fixedParams = useMemo(() => ({ eventGroup: group }), [group])
  const fixedInfo = useMemo(() => [['Hadisə qrupu', EVENT_GROUP_LABELS[group]]], [group])
  const exportSpec = useMemo(() => exportOf(group), [group])
  const fields = useMemo(() => fieldsOf(group), [group])

  return (
    <>
      <div role="tablist" aria-label="Hadisə qrupu" className="flex flex-wrap gap-1 border-b border-border">
        {GROUPS.map((g) => {
          const selected = g === group
          const Icon = ICONS[g]
          return (
            <button
              key={g}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setFilters({ eventGroup: g, eventType: undefined, initiatedBy: undefined, page: undefined })}
              className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2 text-body ${selected ? 'border-primary font-semibold text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'}`}
            >
              <Icon size={16} aria-hidden="true" />
              {EVENT_GROUP_LABELS[g]} abunəliklər
            </button>
          )
        })}
      </div>
      <p className="-mt-2 text-caption text-text-secondary">{NOTES[group]}</p>

      <DetailList
        key={group}
        ctx={ctx}
        caption={`${EVENT_GROUP_LABELS[group]} abunəliklər cədvəli`}
        searchPlaceholder="ID və ya telefon"
        fields={fields}
        fixedParams={fixedParams}
        fixedInfo={fixedInfo}
        columns={COLUMNS}
        rowKey={(e) => e.eventId}
        sortKeys={EVENT_SORT_KEYS}
        defaultSort="occurredAt"
        dateSortKeys={['occurredAt']}
        load={load}
        exportSpec={exportSpec}
      />
    </>
  )
}
