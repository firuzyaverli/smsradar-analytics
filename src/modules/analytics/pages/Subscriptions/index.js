import { CircleCheck, CircleMinus, CirclePlus, Layers, Trash2, Wallet } from 'lucide-react'
import { useCallback, useMemo, useRef } from 'react'
import { useUrlFilters } from '../../hooks/useUrlFilters'
import { isOneOf, SERVICES } from '../../registry/enums'
import { SERVICE_LABELS, SUBSCRIPTION_STATUS_LABELS } from '../../registry/labels'
import { useAnalyticsService } from '../../services/ServiceContext'
import { SUBSCRIPTION_USER_SORT_KEYS, VEHICLE_SUBSCRIPTION_SORT_KEYS } from '../../services/types'
import { formatDisplayDate } from '../../utils/dates'
import { DetailList, SummaryStrip } from '../detail'
import { asEnum, optionsOf } from '../detail/detailModel'
import { PageScaffold } from '../PageScaffold'
import { ServiceCell, statusesText } from '../detail/serviceStatus'

/** One tab per service, no "Hamısı": every number and row belongs to the selected service. */
const TABS = SERVICES.map((s) => [s, SERVICE_LABELS[s]])
const DEFAULT_TAB = 'VEHICLES'

const USER_ID_COLUMN = { key: 'userId', header: 'User ID', sortKey: 'userId', nowrap: true, render: (r) => r.userId }
/** The tables list only these statuses (deleted and pending subscriptions are left out). */
const LISTED_STATUSES = ['ACTIVE', 'NO_BALANCE']
const STATUS_FIELD = { kind: 'select', param: 'status', label: 'Status', options: optionsOf(LISTED_STATUSES, SUBSCRIPTION_STATUS_LABELS) }

/** Full phone shown as digits only: 994501234567. */
const phoneDigits = (phone) => (phone ?? '').replace(/\D/g, '')
const PHONE_FIELD = { kind: 'sensitive', name: 'phone', label: 'Mobil', placeholder: '994501234567' }
const PHONE_COLUMN = { key: 'phone', header: 'Mobil', nowrap: true, render: (r) => phoneDigits(r.phone) }
const PHONE_EXPORT = { header: 'Mobil', width: 16, value: (r) => phoneDigits(r.phone) }

const snapshotExport = { header: 'Snapshot tarixi', width: 14, value: (r) => formatDisplayDate(r.date) }

/**
 * Avtomobillər: a row per vehicle subscription — User ID, full phone, plate, status.
 * Other tabs: a row per user with that service's statuses. Every tab shows the full phone.
 */
const VEHICLE_TABLE = {
  fields: [
    PHONE_FIELD,
    { kind: 'sensitive', name: 'plate', label: 'Maşın nömrəsi', placeholder: '77-RB-234' },
    STATUS_FIELD,
  ],
  columns: [
    USER_ID_COLUMN,
    PHONE_COLUMN,
    { key: 'plate', header: 'Maşın nömrəsi', nowrap: true, render: (r) => r.plate },
    { key: 'status', header: 'Status', nowrap: true, render: (r) => <ServiceCell list={[r.status]} /> },
  ],
  exportSpec: {
    title: 'Abunəliklər — Avtomobillər',
    slug: 'abunelikler-vehicles',
    columns: [
      { header: 'User ID', width: 12, value: (r) => r.userId },
      PHONE_EXPORT,
      { header: 'Maşın nömrəsi', width: 16, value: (r) => r.plate },
      { header: 'Status', width: 16, value: (r) => SUBSCRIPTION_STATUS_LABELS[r.status] },
      snapshotExport,
    ],
  },
  caption: 'Maşınların abunəlikləri',
  rowKey: (r) => r.subscriptionId,
  sortKeys: VEHICLE_SUBSCRIPTION_SORT_KEYS,
}

const userTable = (tab) => ({
  fields: [PHONE_FIELD, STATUS_FIELD],
  columns: [
    USER_ID_COLUMN,
    PHONE_COLUMN,
    { key: tab, header: SERVICE_LABELS[tab], nowrap: true, render: (r) => <ServiceCell list={r.services[tab]} /> },
  ],
  exportSpec: {
    title: `Abunəliklər — ${SERVICE_LABELS[tab]}`,
    slug: `abunelikler-${tab.toLowerCase()}`,
    columns: [
      { header: 'User ID', width: 12, value: (r) => r.userId },
      PHONE_EXPORT,
      { header: SERVICE_LABELS[tab], width: 16, value: (r) => statusesText(r.services[tab]) },
      snapshotExport,
    ],
  },
  caption: 'İstifadəçilərin abunəlikləri',
  rowKey: (r) => r.userId,
  sortKeys: SUBSCRIPTION_USER_SORT_KEYS,
})

const tableFor = (tab) => (tab === 'VEHICLES' ? VEHICLE_TABLE : userTable(tab))

const SUMMARY = [
  {
    key: 'total',
    label: 'Ümumi',
    scope: 'snapshot',
    icon: Layers,
    tone: 'violet',
    hint: 'Bazada indiyədək yaradılmış bütün abunəliklər, silinənlər daxil.',
  },
  { key: 'active', label: 'Aktiv', scope: 'snapshot', icon: CircleCheck, tone: 'teal', hint: 'Son gün Aktiv statusunda olan abunəliklər.' },
  {
    key: 'noBalance',
    label: 'Ödəniş gözləyir',
    scope: 'snapshot',
    icon: Wallet,
    tone: 'amber',
    hint: 'Son gün "Balans yoxdur" statusunda olan abunəliklər: ödəniş alınmayıb.',
  },
  {
    key: 'deleted',
    label: 'Silinib',
    scope: 'snapshot',
    icon: Trash2,
    tone: 'red',
    hint: 'İndiyədək silinmiş abunəliklər (Deaktiv + Ləğv edilib). Deaktiv edilən abunəlik 5 dəqiqə sonra avtomatik silinir.',
  },
  { key: 'created', label: 'Yeni abunə', icon: CirclePlus, tone: 'blue', hint: 'İnterval ərzində yaradılan abunəliklər.' },
  {
    key: 'deletions',
    label: 'Silinən',
    icon: CircleMinus,
    tone: 'orange',
    hint: 'İnterval ərzində deaktiv edilən və ya ləğv edilən (yəni silinən) abunəliklər.',
  },
]

const SUMMARY_GROUPS = [
  { title: 'Bazadakı vəziyyət', keys: ['total', 'active', 'noBalance', 'deleted'] },
  { title: 'Seçilmiş interval ərzində', keys: ['created', 'deletions'] },
]

export function SubscriptionsPage() {
  return (
    <PageScaffold page="subscriptions" title="Abunəliklər" dateRangeInContent>
      {(ctx) => <SubscriptionsContent {...ctx} />}
    </PageScaffold>
  )
}

/** Cards + the selected service's table, both on the range's last day. */
function SubscriptionsContent(ctx) {
  const service = useAnalyticsService()
  const { dataset, range } = ctx
  const { filters, setFilters } = useUrlFilters('subscriptions')
  const tab = isOneOf(SERVICES, filters.service) ? filters.service : DEFAULT_TAB
  const tabRefs = useRef([])

  const loadSummary = useCallback(
    () => service.getSubscriptionSummary({ dataset, from: range.from, to: range.to, service: tab }),
    [service, dataset, range.from, range.to, tab],
  )
  const load = useCallback(
    (r) => {
      const base = {
        dataset: r.dataset,
        from: r.from,
        to: r.to,
        page: r.page,
        pageSize: r.pageSize,
        sortBy: r.sortBy,
        sortOrder: r.sortOrder,
        search: r.search,
        phone: r.sensitive.phone,
        statuses: r.params.status ? [r.params.status] : LISTED_STATUSES,
      }
      const svc = asEnum(SERVICES, r.params.service) ?? DEFAULT_TAB
      return svc === 'VEHICLES'
        ? service.getVehicleSubscriptions({ ...base, plate: r.sensitive.plate })
        : service.getSubscriptionUsers({ ...base, service: svc })
    },
    [service],
  )

  const fixedParams = useMemo(() => ({ service: tab }), [tab])
  const fixedInfo = useMemo(() => [['Xidmət', SERVICE_LABELS[tab]]], [tab])
  const table = useMemo(() => tableFor(tab), [tab])
  // A new tab starts on page 1; the old Qəza tarixçəsi param is dropped.
  const selectTab = (value) => setFilters({ service: value, accident: undefined, page: undefined })

  const onTabKey = (e, i) => {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!delta) return
    e.preventDefault()
    const next = (i + delta + TABS.length) % TABS.length
    tabRefs.current[next]?.focus()
    selectTab(TABS[next]?.[0])
  }

  return (
    <>
      <div role="tablist" aria-label="Xidmət" className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map(([value, label], i) => {
          const selected = value === tab
          return (
            <button
              key={label}
              ref={(el) => {
                tabRefs.current[i] = el
              }}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onKeyDown={(e) => onTabKey(e, i)}
              onClick={() => selectTab(value)}
              className={`-mb-px border-b-2 px-4 py-2 text-body ${selected ? 'border-primary font-semibold text-primary' : 'border-transparent text-text-secondary hover:text-text-primary'}`}
            >
              {label}
            </button>
          )
        })}
      </div>

      <SummaryStrip
        title="Abunəliklər üzrə xülasə"
        items={SUMMARY}
        groups={SUMMARY_GROUPS}
        load={loadSummary}
        from={range.from}
        to={range.to}
        refreshToken={ctx.refreshToken}
      />
      <p className="-mt-2 text-caption text-text-secondary">
        Ümumi = Aktiv + Ödəniş gözləyir + Silinib + Gözləmədə/Naməlum statusunda olanlar. Deaktiv edilən abunəlik 5 dəqiqə sonra
        avtomatik silinir, ona görə Deaktiv və Ləğv edilib birlikdə "Silinib" sayılır. Cədvəldə yalnız Aktiv və Balans yoxdur
        statusunda olan abunəliklər göstərilir.
      </p>

      <DetailList
        key={tab}
        toolbarStart={ctx.dateControls}
        ctx={ctx}
        caption={`${table.caption}, ${formatDisplayDate(range.to)}`}
        fields={table.fields}
        fixedParams={fixedParams}
        fixedInfo={fixedInfo}
        columns={table.columns}
        rowKey={table.rowKey}
        sortKeys={table.sortKeys}
        defaultSort="userId"
        dateSortKeys={['userId']}
        load={load}
        exportSpec={table.exportSpec}
        unavailableTitle={`${formatDisplayDate(range.to)} tarixi üzrə status snapshot-u mövcud deyil`}
      />
    </>
  )
}
