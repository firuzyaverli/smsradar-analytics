import { ListPlus } from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { Banner } from '../../components'
import { useUrlFilters } from '../../hooks/useUrlFilters'
import { AUTO_REPORT_FILTERS, AUTO_REPORT_PACKAGES, CARD_FILTERS, LOTTERY_FILTERS, SERVICE_FILTERS, USER_ACCOUNT_STATUSES, VEHICLE_SERVICE_FILTERS } from '../../registry/enums'
import {
  AUTO_REPORT_FILTER_LABELS,
  AUTO_REPORT_PACKAGE_LABELS,
  CARD_FILTER_LABELS,
  deletedLabelOf,
  LOG_CATEGORY_LABELS,
  LOG_COLUMN_LABELS,
  LOTTERY_FILTER_LABELS,
  OPERATOR_LABELS,
  SERVICE_FILTER_LABELS,
  USER_ACCOUNT_STATUS_LABELS,
} from '../../registry/labels'
import { useAnalyticsService, useClock } from '../../services/ServiceContext'
import { USER_SORT_KEYS } from '../../services/types'
import { formatNumber } from '../../utils/format'
import { formatDisplayDate, todayIn } from '../../utils/dates'
import { DetailList } from '../detail'
import { asEnum, optionsOf } from '../detail/detailModel'
import { DateTime } from '../detail/format'
import { PageScaffold } from '../PageScaffold'
import { AccountStatusBadge } from './badges'
import { ServiceCell, statusesText } from '../detail/serviceStatus'
import { LogView, SetDialog } from '../../log'
import { logTargetProblem, setFiltersLabel, suggestLogTarget } from './setTarget'

/**
 * Ümumi statistika (formerly İstifadəçilər): one row per user, every figure on the list's last
 * day — subscription statuses from the same daily snapshot as the totals, so with no other
 * filter a Set equals the day's statistics. Fields follow the general admin's users table. Şifrə and Əmr are left out on
 * purpose (read-only analytics, no credentials). The phone is the full number, digits only, like
 * the analytics (bug 8, 10.12.2026).
 * Qeydiyyat tarixi has its own from/to (either may be empty) instead of the header range.
 */
/** Full phone shown as digits only: 994501234567. */
const phoneDigits = (phone) => (phone ?? '').replace(/\D/g, '')

const FIELDS = [
  { kind: 'dateRange', fromParam: 'regFrom', toParam: 'regTo', label: 'Qeydiyyat tarixi' },
  { kind: 'select', param: 'vehicles', label: 'Avtomobillər', options: optionsOf(VEHICLE_SERVICE_FILTERS, SERVICE_FILTER_LABELS) },
  // Vəsiqələr: a deactivated subscription is deleted — "Silinən" like everywhere (user, 14.12.2026)
  { kind: 'select', param: 'licenses', label: 'Sürücülük vəsiqələri', options: optionsOf(SERVICE_FILTERS, { ...SERVICE_FILTER_LABELS, DEACTIVATED: deletedLabelOf('LICENSES') }) },
  { kind: 'select', param: 'exam', label: 'İmtahan', options: optionsOf(SERVICE_FILTERS, SERVICE_FILTER_LABELS) },
  { kind: 'select', param: 'premium', label: 'Premium', options: optionsOf(SERVICE_FILTERS, SERVICE_FILTER_LABELS) },
  { kind: 'select', param: 'card', label: 'Kart', options: optionsOf(CARD_FILTERS, CARD_FILTER_LABELS) },
  { kind: 'select', param: 'report', label: 'Avto hesabat', options: optionsOf(AUTO_REPORT_FILTERS, AUTO_REPORT_FILTER_LABELS) },
  { kind: 'select', param: 'lottery', label: 'Loto şansları', options: optionsOf(LOTTERY_FILTERS, LOTTERY_FILTER_LABELS) },
  { kind: 'select', param: 'status', label: 'Status', options: optionsOf(USER_ACCOUNT_STATUSES, USER_ACCOUNT_STATUS_LABELS) },
]

const SERVICE_HEADERS = { VEHICLES: 'Avtomobillər', LICENSES: 'Sürücülük vəsiqələri', EXAM: 'İmtahan', PREMIUM: 'Premium' }

const COLUMNS = [
  { key: 'userId', header: 'User ID', sortKey: 'userId', nowrap: true, render: (u) => u.userId },
  { key: 'registeredAt', header: 'Qeydiyyat tarixi', sortKey: 'registeredAt', nowrap: true, render: (u) => <DateTime iso={u.registeredAt} /> },
  { key: 'phone', header: 'Nömrə', nowrap: true, render: (u) => phoneDigits(u.phone) },
  ...(['VEHICLES', 'LICENSES', 'EXAM', 'PREMIUM']).map((s) => ({ key: s, header: SERVICE_HEADERS[s], nowrap: true, render: (u) => <ServiceCell list={u.services[s]} service={s} /> })),
  { key: 'card', header: 'Kart', nowrap: true, render: (u) => cardText(u) },
  // Reports bought up to the list's last day, per package.
  { key: 'report', header: 'Avto hesabat', nowrap: true, render: (u) => reportText(u) },
  // One chance per successful Premium payment, up to the list's last day.
  { key: 'lottery', header: 'Loto şansları', sortKey: 'lotteryChances', align: 'right', nowrap: true, render: (u) => (u.lotteryChances > 0 ? formatNumber(u.lotteryChances) : '—') },
  { key: 'operator', header: 'Operator', nowrap: true, render: (u) => OPERATOR_LABELS[u.operator] },
  { key: 'status', header: 'Status', render: (u) => <AccountStatusBadge status={u.accountStatus} /> },
]

const EXPORT = {
  title: 'Ümumi statistika',
  slug: 'umumi-statistika',
  columns: [
    { header: 'User ID', width: 12, type: 'id', value: (u) => u.userId },
    { header: 'Qeydiyyat tarixi', width: 20, type: 'datetime', value: (u) => u.registeredAt },
    { header: 'Nömrə', width: 16, value: (u) => phoneDigits(u.phone) },
    ...(['VEHICLES', 'LICENSES', 'EXAM', 'PREMIUM']).map((s) => ({ header: SERVICE_HEADERS[s], width: 20, value: (u) => statusesText(u.services[s], s) ?? '—' })),
    { header: 'Kart', width: 14, value: (u) => cardText(u) },
    { header: 'Avto hesabat', width: 18, value: (u) => reportText(u) },
    { header: 'Loto şansları', width: 14, value: (u) => (u.lotteryChances > 0 ? u.lotteryChances : '—') },
    { header: 'Operator', width: 12, value: (u) => OPERATOR_LABELS[u.operator] },
    { header: 'Status', width: 10, value: (u) => USER_ACCOUNT_STATUS_LABELS[u.accountStatus] },
  ],
}

/** Kart on the list's last day, in the filter's words (Aktiv kart / Kartı silinmiş); "—" when never added. */
const cardText = (u) => (!u.hasCard ? '—' : CARD_FILTER_LABELS[u.cardActive ? 'ACTIVE' : 'DELETED'])

/** Avto hesabat reports a user bought by the day: "3 AZN × 2 · 6 AZN × 1"; "—" when none. */
const reportText = (u) =>
  AUTO_REPORT_PACKAGES.filter((p) => u.autoReports[p] > 0)
    .map((p) => `${AUTO_REPORT_PACKAGE_LABELS[p]} × ${u.autoReports[p]}`)
    .join(' · ') || '—'

/** Lower bound used when Qeydiyyat tarixi "from" is empty: "from the beginning". */
const REGISTRATION_EPOCH = '2000-01-01'

const TABS = [
  ['list', 'Siyahı'],
  ['log', 'Log'],
]

/** Log rows whose Set value is a sum (subscriptions / chances / sold reports) rather than the number of users. */
const SET_SUM_KEY = {
  VEHICLES: 'VEHICLES',
  DRIVING_LICENSES: 'LICENSES',
  EXAM: 'EXAM',
  PREMIUM_USERS: 'PREMIUM',
  CHANCE: 'lotteryChances',
  AUTO_REPORT_AZN3: 'autoReportAzn3',
  AUTO_REPORT_AZN6: 'autoReportAzn6',
}

const setBtn =
  'inline-flex h-10 items-center gap-2 rounded-[var(--radius-control)] border border-primary bg-card px-3 text-body text-primary hover:bg-neutral-bg disabled:opacity-50'

export function UsersPage() {
  return (
    <PageScaffold page="users" title="Ümumi statistika" hideDateRange>
      {(ctx) => <UsersContent {...ctx} />}
    </PageScaffold>
  )
}

function UsersContent(ctx) {
  const service = useAnalyticsService()
  const now = useClock()
  const { filters, setFilters } = useUrlFilters('users')
  const tab = filters.view === 'log' ? 'log' : 'list'
  const tabRefs = useRef([])
  const [setRequest, setSetRequest] = useState(null)
  const [saved, setSaved] = useState(null)
  const [logToken, setLogToken] = useState(0)

  // Qeydiyyat tarixi from/to replaces the header range: empty "from" = from the beginning,
  // empty "to" = today. The Set column is this "to".
  const today = todayIn(now())
  const listCtx = useMemo(
    // openStart: no start was chosen → the Excel file does not name the made-up one
    // regTo = the last included registration day, like the header "to"
    () => ({ ...ctx, range: { from: filters.regFrom ?? REGISTRATION_EPOCH, to: filters.regTo ?? today, openStart: !filters.regFrom } }),
    [ctx, filters.regFrom, filters.regTo, today],
  )

  const load = useCallback(
    (r) =>
      service.getUserRegistrations({
        dataset: r.dataset,
        from: r.from,
        to: r.to,
        page: r.page,
        pageSize: r.pageSize,
        sortBy: r.sortBy,
        sortOrder: r.sortOrder,
        search: r.search,
        services: {
          VEHICLES: asEnum(VEHICLE_SERVICE_FILTERS, r.params.vehicles),
          LICENSES: asEnum(SERVICE_FILTERS, r.params.licenses),
          EXAM: asEnum(SERVICE_FILTERS, r.params.exam),
          PREMIUM: asEnum(SERVICE_FILTERS, r.params.premium),
        },
        autoReport: asEnum(AUTO_REPORT_FILTERS, r.params.report),
        card: asEnum(CARD_FILTERS, r.params.card),
        lottery: asEnum(LOTTERY_FILTERS, r.params.lottery),
        accountStatus: asEnum(USER_ACCOUNT_STATUSES, r.params.status),
      }),
    [service],
  )

  // Set counts the whole filtered list (all pages), not just the visible one.
  // Service rows count subscriptions (like the daily totals), "Loto şansları" the chances,
  // Avto hesabat the sold reports, the other rows users.
  const setTarget = setRequest ? suggestLogTarget(setRequest.params) : null
  // Keyed by the category string: setTarget is a new object on every render.
  const sumKey = setTarget ? SET_SUM_KEY[setTarget.category] : undefined
  const loadCount = useMemo(
    () =>
      setRequest
        ? async () => {
            const page = (await load({ ...setRequest, page: 1, pageSize: 1 })).data
            return { value: sumKey ? (page.sums?.[sumKey] ?? 0) : page.total, users: page.total }
          }
        : null,
    [setRequest, sumKey, load],
  )

  const selectTab = (t) => setFilters({ view: t === 'list' ? undefined : t }, { replace: true })
  const onTabKey = (e, i) => {
    const delta = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!delta) return
    e.preventDefault()
    const next = (i + delta + TABS.length) % TABS.length
    tabRefs.current[next]?.focus()
    selectTab(TABS[next]?.[0] ?? 'list')
  }

  return (
    <>
      <div role="tablist" aria-label="İstifadəçilər görünüşü" className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map(([value, label], i) => {
          const selected = value === tab
          return (
            <button
              key={value}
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

      {tab === 'log' ? (
        <LogView dataset={ctx.dataset} refreshToken={ctx.refreshToken + logToken} />
      ) : (
        <>
          {saved && (
            <Banner>
              <span className="flex flex-wrap items-center gap-3">
                “{saved}” Log-a yazıldı.
                <button type="button" className="font-semibold text-primary hover:underline" onClick={() => selectTab('log')}>
                  Log-a bax
                </button>
              </span>
            </Banner>
          )}
          <DetailList
            ctx={listCtx}
            caption="İstifadəçilər cədvəli"
            searchPlaceholder="User ID və ya telefon"
            fields={FIELDS}
            columns={COLUMNS}
            rowKey={(u) => u.userId}
            sortKeys={USER_SORT_KEYS}
            defaultSort="registeredAt"
            dateSortKeys={['registeredAt']}
            load={load}
            exportSpec={EXPORT}
            renderActions={(request, ready) => (
              <button type="button" className={setBtn} disabled={!ready} onClick={() => setSetRequest(request)}>
                <ListPlus size={16} aria-hidden="true" />
                Set
              </button>
            )}
          />
        </>
      )}

      {setRequest && loadCount && (
        <SetDialog
          dataset={ctx.dataset}
          date={setRequest.to}
          filters={setFiltersLabel(FIELDS, setRequest)}
          loadCount={loadCount}
          target={setTarget}
          problem={logTargetProblem(setRequest.params)}
          onClose={() => setSetRequest(null)}
          onSaved={(target) => {
            setSetRequest(null)
            setSaved(`${LOG_CATEGORY_LABELS[target.category]} — ${LOG_COLUMN_LABELS[target.column]}, ${formatDisplayDate(setRequest.to)}`)
            setLogToken((t) => t + 1)
          }}
        />
      )}
    </>
  )
}
