import { CircleCheck, CircleMinus, CirclePlus, CircleX, Layers, Trash2, Wallet } from 'lucide-react'
import { useCallback, useMemo, useRef } from 'react'
import { useUrlFilters } from '../../hooks/useUrlFilters'
import { isOneOf, SERVICES } from '../../registry/enums'
import { deletedLabelOf, SERVICE_LABELS, serviceStatusLabel } from '../../registry/labels'
import { useAnalyticsService } from '../../services/ServiceContext'
import { SUBSCRIPTION_USER_SORT_KEYS, VEHICLE_SUBSCRIPTION_SORT_KEYS } from '../../services/types'
import { formatDisplayDate, liveMomentLabel } from '../../utils/dates'
import { formatNumber } from '../../utils/format'
import { DetailList, SummaryStrip } from '../detail'
import { asEnum } from '../detail/detailModel'
import { PageScaffold } from '../PageScaffold'
import { ServiceCell, statusesText } from '../detail/serviceStatus'

/** One tab per service, no "Hamısı": every number and row belongs to the selected service. */
const TABS = SERVICES.map((s) => [s, SERVICE_LABELS[s]])
const DEFAULT_TAB = 'VEHICLES'

const USER_ID_COLUMN = { key: 'userId', header: 'User ID', sortKey: 'userId', nowrap: true, render: (r) => r.userId }
/**
 * Status filter of a tab (user, 14.12.2026): the list without a status = the tab's Ümumi card, so
 * Premium / İmtahan / Vəsiqələr list the deleted ones too (Deaktiv / Silinən) — Avtomobillər has none
 * (a deleted vehicle is gone from the base, not in Ümumi). Balans yoxdur includes Gözləmədə.
 */
const STATUSES_OF = (tab) => (tab === 'VEHICLES' ? ['ACTIVE', 'NO_BALANCE'] : ['ACTIVE', 'NO_BALANCE', 'DELETED'])
const statusFieldOf = (tab) => ({
  kind: 'select',
  param: 'status',
  label: 'Status',
  options: STATUSES_OF(tab).map((v) => [v, v === 'DELETED' ? deletedLabelOf(tab) : serviceStatusLabel(tab, v)]),
})
/** What the list counts with no status chosen: Avtomobillər Aktiv + Balans yoxdur (= Ümumi), the rest everything. */
const listedStatusesOf = (tab) => (tab === 'VEHICLES' ? ['ACTIVE', 'NO_BALANCE'] : undefined)

/** Full phone shown as digits only: 994501234567. */
const phoneDigits = (phone) => (phone ?? '').replace(/\D/g, '')
const PHONE_FIELD = { kind: 'sensitive', name: 'phone', label: 'Mobil', placeholder: '0501234567' }
const PHONE_COLUMN = { key: 'phone', header: 'Mobil', nowrap: true, render: (r) => phoneDigits(r.phone) }
const PHONE_EXPORT = { header: 'Mobil', width: 16, value: (r) => phoneDigits(r.phone) }

const snapshotExport = { header: 'Snapshot tarixi', width: 14, type: 'date', value: (r) => r.date }

/**
 * Avtomobillər / Vəsiqələr: a row per subscription (their cards count subscriptions) — User ID, full
 * phone, plate / license, status. Premium / İmtahan: a row per user (their cards count users).
 */
const VEHICLE_TABLE = {
  fields: [
    PHONE_FIELD,
    { kind: 'sensitive', name: 'plate', label: 'Maşın nömrəsi', placeholder: '77-RB-234' },
    statusFieldOf('VEHICLES'),
  ],
  columns: [
    USER_ID_COLUMN,
    PHONE_COLUMN,
    { key: 'plate', header: 'Maşın nömrəsi', nowrap: true, render: (r) => r.plate },
    { key: 'status', header: 'Status', nowrap: true, render: (r) => <ServiceCell list={[r.status]} service="VEHICLES" /> },
  ],
  exportSpec: {
    title: 'Abunəliklər — Avtomobillər',
    slug: 'abunelikler-vehicles',
    columns: [
      { header: 'User ID', width: 12, type: 'id', value: (r) => r.userId },
      PHONE_EXPORT,
      { header: 'Maşın nömrəsi', width: 16, value: (r) => r.plate },
      { header: 'Status', width: 16, value: (r) => serviceStatusLabel('VEHICLES', r.status) },
      snapshotExport,
    ],
  },
  caption: 'Maşınların abunəlikləri',
  rowKey: (r) => r.subscriptionId,
  sortKeys: VEHICLE_SUBSCRIPTION_SORT_KEYS,
}

const LICENSE_TABLE = {
  fields: [PHONE_FIELD, statusFieldOf('LICENSES')],
  columns: [
    USER_ID_COLUMN,
    PHONE_COLUMN,
    { key: 'license', header: 'Vəsiqə', nowrap: true, render: (r) => r.license },
    { key: 'status', header: 'Status', nowrap: true, render: (r) => <ServiceCell list={[r.status]} service="LICENSES" /> },
  ],
  exportSpec: {
    title: 'Abunəliklər — Vəsiqələr',
    slug: 'abunelikler-licenses',
    columns: [
      { header: 'User ID', width: 12, type: 'id', value: (r) => r.userId },
      PHONE_EXPORT,
      { header: 'Vəsiqə', width: 16, value: (r) => r.license },
      { header: 'Status', width: 16, value: (r) => serviceStatusLabel('LICENSES', r.status) },
      snapshotExport,
    ],
  },
  caption: 'Vəsiqələrin abunəlikləri',
  rowKey: (r) => r.subscriptionId,
  sortKeys: VEHICLE_SUBSCRIPTION_SORT_KEYS,
}

const userTable = (tab) => ({
  fields: [PHONE_FIELD, statusFieldOf(tab)],
  columns: [
    USER_ID_COLUMN,
    PHONE_COLUMN,
    { key: tab, header: SERVICE_LABELS[tab], nowrap: true, render: (r) => <ServiceCell list={r.services[tab]} service={tab} /> },
  ],
  exportSpec: {
    title: `Abunəliklər — ${SERVICE_LABELS[tab]}`,
    slug: `abunelikler-${tab.toLowerCase()}`,
    columns: [
      { header: 'User ID', width: 12, type: 'id', value: (r) => r.userId },
      PHONE_EXPORT,
      { header: SERVICE_LABELS[tab], width: 16, value: (r) => statusesText(r.services[tab], tab) },
      snapshotExport,
    ],
  },
  caption: 'İstifadəçilərin abunəlikləri',
  rowKey: (r) => r.userId,
  sortKeys: SUBSCRIPTION_USER_SORT_KEYS,
})

const tableFor = (tab) => (tab === 'VEHICLES' ? VEHICLE_TABLE : tab === 'LICENSES' ? LICENSE_TABLE : userTable(tab))

/**
 * Summary cards of a tab — the same counts as every other page (user, 09.12.2026): Premium /
 * İmtahan count USERS by their last status (Deaktiv = no open subscription); Avtomobillər has no
 * deleted part in Ümumi (a deleted vehicle is gone from the real DB, Ümumi = Aktiv + Balans yoxdur);
 * Vəsiqələr counts subscriptions. Balans yoxdur includes Gözləmədə everywhere.
 */
const USER_UNIT_TABS = ['PREMIUM', 'EXAM']
const TOTAL_HINTS = {
  USER: 'İndiyədək qoşulmuş istifadəçilər — hər istifadəçi bir dəfə, son statusuna görə (Aktiv + Balans yoxdur + Deaktiv).',
  VEHICLES: 'Bazadakı maşın abunəlikləri: Aktiv + Balans yoxdur. Silinən maşın bazadan silinir, Ümumi-yə daxil deyil.',
  LICENSES: 'Bazada indiyədək yaradılmış bütün abunəliklər: Aktiv + Balans yoxdur + Silinən.',
}
const unitOf = (tab) => (USER_UNIT_TABS.includes(tab) ? 'USER' : tab)
function summaryFor(tab) {
  const user = USER_UNIT_TABS.includes(tab)
  return [
    { key: 'total', label: 'Ümumi', scope: 'snapshot', icon: Layers, tone: 'violet', hint: TOTAL_HINTS[unitOf(tab)] },
    { key: 'active', label: 'Aktiv', scope: 'snapshot', icon: CircleCheck, tone: 'teal', hint: user ? 'Son gün abunəliyi Aktiv olan istifadəçilər.' : 'Son gün Aktiv statusunda olan abunəliklər.' },
    {
      key: 'noBalance',
      label: 'Balans yoxdur',
      scope: 'snapshot',
      icon: Wallet,
      tone: 'amber',
      hint: 'Son gün Balans yoxdur statusunda: ödəniş alınmayıb.',
    },
    ...(tab === 'VEHICLES'
      ? [
          {
            key: 'deleted',
            // user, 12.12.2026: a deactivated vehicle is deleted — Silinən, outside Ümumi
            label: 'Silinən',
            scope: 'snapshot',
            icon: Trash2,
            tone: 'red',
            hint: 'İndiyədək silinmiş (deaktiv edilmiş) maşınlar. Deaktiv edilən maşın sistemdən silinir: bazada deyil, Ümumi-yə daxil deyil.',
          },
        ]
      : [
          {
            key: 'deleted',
            // Premium / İmtahan are not deleted, only deactivated (user, 10.12.2026)
            label: deletedLabelOf(tab),
            scope: 'snapshot',
            // a deactivated Premium / İmtahan is not deleted: no trash icon there; Vəsiqələr is deleted
            icon: user ? CircleX : Trash2,
            tone: 'red',
            hint: user ? 'Son statusu Deaktiv olan istifadəçilər — açıq abunəliyi yoxdur.' : 'İndiyədək silinmiş vəsiqələr. İstifadəçi qalır, vəsiqəsi silinir.',
          },
        ]),
    {
      key: 'created',
      label: 'Yeni abunə',
      icon: CirclePlus,
      tone: 'blue',
      hint: user ? 'İnterval ərzində abunə olan istifadəçilər — bir neçə dəfə abunə olan bir dəfə sayılır.' : 'İnterval ərzində yaradılan abunəliklər.',
    },
    {
      key: 'deletions',
      label: user ? 'Deaktiv edən' : 'Silinən',
      icon: CircleMinus,
      tone: 'orange',
      hint: user
        ? 'İnterval ərzində deaktiv edən istifadəçilər — bir neçə dəfə edən bir dəfə sayılır. "Aktiv ikən" = Abunəlik analitikasında "Deaktiv olan" (istifadəçi + admin).'
        : `İnterval ərzində silinən ${tab === 'VEHICLES' ? 'maşınlar (silinən maşın bazadan silinir, geri qayıtmır)' : 'vəsiqələr'} — hər biri bir dəfə. "Aktiv ikən" = Abunəlik analitikasında "Deaktiv olan" (istifadəçi + admin).`,
      detail: (d) =>
        d.deletionsFromActive === null || d.deletionsFromActive === undefined
          ? null
          : `Aktiv ikən: ${formatNumber(d.deletionsFromActive)} · Balans yoxdur ikən: ${formatNumber(d.deletionsFromNoBalance)}`,
    },
  ]
}

const SUMMARY_GROUPS = [
  { title: 'Bazadakı vəziyyət', keys: ['total', 'active', 'noBalance', 'deleted'] },
  { title: 'Seçilmiş interval ərzində', keys: ['created', 'deletions'] },
]

/** Note under the cards, per tab. */
const SUMMARY_NOTES = {
  USER: 'Hər istifadəçi bir dəfə, son statusuna görə sayılır: Ümumi = Aktiv + Balans yoxdur + Deaktiv.',
  VEHICLES: 'Ümumi = Aktiv + Balans yoxdur (bazada olan maşınlar). Silinən = indiyədək deaktiv edilib silinən maşınlar — Ümumi-yə daxil deyil.',
  LICENSES: 'Ümumi = Aktiv + Balans yoxdur + Silinən. Deaktiv edilən abunəlik 5 dəqiqə sonra avtomatik silinir, ona görə Deaktiv və Ləğv edilib birlikdə "Silinən" sayılır. Hər sətir bir abunəlikdir (bir istifadəçinin bir neçə vəsiqəsi ola bilər).',
}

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
      }
      const svc = asEnum(SERVICES, r.params.service) ?? DEFAULT_TAB
      const wanted = asEnum(STATUSES_OF(svc), r.params.status)
      const statuses = wanted ? [wanted] : listedStatusesOf(svc)
      if (svc === 'VEHICLES') return service.getVehicleSubscriptions({ ...base, statuses, plate: r.sensitive.plate })
      if (svc === 'LICENSES') return service.getLicenseSubscriptions({ ...base, statuses })
      return service.getSubscriptionUsers({ ...base, statuses, service: svc })
    },
    [service],
  )

  const fixedParams = useMemo(() => ({ service: tab }), [tab])
  const fixedInfo = useMemo(() => [['Xidmət', SERVICE_LABELS[tab]]], [tab])
  const table = useMemo(() => tableFor(tab), [tab])
  // The list is a state, not the interval's events (17.12.2026): "Dünən" + "Silinən" = everything
  // deleted up to yesterday's end — said next to the filters, with the card that counts the interval.
  const moment = liveMomentLabel(range.to, ctx.metrics.generatedAt, service.isLive)
  const listNote = `Siyahı ${moment ? `${moment} vəziyyətidir` : `${formatDisplayDate(range.to)} gününün sonuna olan vəziyyətdir`}, interval ərzində baş verənlər deyil.${
    filters.status === 'DELETED' && tab !== 'VEHICLES'
      ? ` «${deletedLabelOf(tab)}» — həmin vaxtadək ${USER_UNIT_TABS.includes(tab) ? 'deaktiv olanların hamısı' : 'silinənlərin hamısı'}; yalnız interval ərzindəkilər yuxarıda, «Seçilmiş interval ərzində» → «${USER_UNIT_TABS.includes(tab) ? 'Deaktiv edən' : 'Silinən'}» kartındadır.`
      : ''
  }`
  // A new tab starts on page 1.
  const selectTab = (value) => setFilters({ service: value, page: undefined })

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
        items={summaryFor(tab)}
        groups={SUMMARY_GROUPS}
        load={loadSummary}
        from={range.from}
        to={range.to}
        refreshToken={ctx.refreshToken}
      />
      <p className="-mt-2 text-caption text-text-secondary">
        {SUMMARY_NOTES[unitOf(tab)]} {tab === 'VEHICLES' ? 'Cədvəldə bazadakı maşınlar (Aktiv və Balans yoxdur) göstərilir.' : `Cədvəldə hamısı göstərilir, ${deletedLabelOf(tab)} də daxil — siyahının sayı = Ümumi.`}
      </p>

      <DetailList
        key={tab}
        toolbarStart={ctx.dateControls}
        note={listNote}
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
