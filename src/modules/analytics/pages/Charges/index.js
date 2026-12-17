import { BadgeCheck, CircleCheck, CircleX, Repeat } from 'lucide-react'
import { useCallback } from 'react'
import { StatusLabel } from '../../components'
import { CHARGE_METHODS, CHARGE_STATUSES, SERVICES } from '../../registry/enums'
import { CHARGE_METHOD_LABELS, CHARGE_STATUS_LABELS, SERVICE_LABELS } from '../../registry/labels'
import { useAnalyticsService } from '../../services/ServiceContext'
import { CHARGE_SORT_KEYS } from '../../services/types'
import { DetailList, SummaryStrip } from '../detail'
import { asEnum, optionsOf } from '../detail/detailModel'
import { DateTime } from '../detail/format'
import { PageScaffold } from '../PageScaffold'

/** Full phone shown as digits only: 994501234567. */
const phoneDigits = (phone) => (phone ?? '').replace(/\D/g, '')

const FIELDS = [
  { kind: 'id', param: 'transactionId', label: 'Transaction ID', placeholder: 'CHG-20261130-000001' },
  { kind: 'id', numeric: true, param: 'subscriptionId', label: 'Subscription ID', placeholder: '48210' },
  { kind: 'id', numeric: true, param: 'userId', label: 'User ID', placeholder: '104821' },
  { kind: 'sensitive', name: 'phone', label: 'Mobil', placeholder: '0501234567' },
  { kind: 'select', param: 'service', label: 'Xidmət', options: optionsOf(SERVICES, SERVICE_LABELS) },
  { kind: 'select', param: 'status', label: 'Status', options: optionsOf(CHARGE_STATUSES, CHARGE_STATUS_LABELS) },
  { kind: 'select', param: 'method', label: 'Metod', options: optionsOf(CHARGE_METHODS, CHARGE_METHOD_LABELS) },
]

const COLUMNS = [
  { key: 'transactionId', header: 'Transaction ID', sortKey: 'transactionId', nowrap: true, render: (c) => c.transactionId },
  { key: 'subscriptionId', header: 'Subscription ID', sortKey: 'subscriptionId', nowrap: true, render: (c) => c.subscriptionId },
  { key: 'userId', header: 'User ID', sortKey: 'userId', nowrap: true, render: (c) => c.userId },
  { key: 'phone', header: 'Mobil', nowrap: true, render: (c) => phoneDigits(c.phone) },
  { key: 'service', header: 'Xidmət', sortKey: 'service', nowrap: true, render: (c) => SERVICE_LABELS[c.service] },
  { key: 'method', header: 'Metod', nowrap: true, render: (c) => CHARGE_METHOD_LABELS[c.method] },
  { key: 'status', header: 'Status', sortKey: 'status', nowrap: true, render: (c) => <StatusLabel status={c.status} kind="charge" /> },
  { key: 'chargedAt', header: 'Charge tarixi', sortKey: 'chargedAt', nowrap: true, render: (c) => <DateTime iso={c.chargedAt} /> },
]

const EXPORT = {
  title: 'Charge əməliyyatları',
  slug: 'charge-emeliyyatlari',
  columns: [
    { header: 'Transaction ID', width: 22, type: 'id', value: (c) => c.transactionId },
    { header: 'Subscription ID', width: 16, type: 'id', value: (c) => c.subscriptionId },
    { header: 'User ID', width: 12, type: 'id', value: (c) => c.userId },
    { header: 'Mobil', width: 16, value: (c) => phoneDigits(c.phone) },
    { header: 'Xidmət', width: 14, value: (c) => SERVICE_LABELS[c.service] },
    { header: 'Metod', width: 14, value: (c) => CHARGE_METHOD_LABELS[c.method] },
    { header: 'Status', width: 12, value: (c) => CHARGE_STATUS_LABELS[c.status] },
    { header: 'Charge tarixi', width: 20, type: 'datetime', value: (c) => c.chargedAt },
    { header: 'Xəta kodu', width: 22, value: (c) => c.errorCode ?? null },
    { header: 'Xəta mesajı', width: 26, value: (c) => c.errorMessage ?? null },
  ],
}

const SUMMARY = [
  { key: 'attempts', label: 'Cəhdlər', icon: Repeat, tone: 'blue' },
  { key: 'successful', label: 'Uğurlu', icon: CircleCheck, tone: 'teal' },
  { key: 'failed', label: 'Uğursuz', icon: CircleX, tone: 'red' },
  { key: 'uniqueSuccessfulSubscriptions', label: 'Uğurla charge olunan unikal abunəlik', icon: BadgeCheck, tone: 'amber' },
]

export function ChargesPage() {
  return (
    <PageScaffold page="charges" title="Charge əməliyyatları">
      {(ctx) => <ChargesContent {...ctx} />}
    </PageScaffold>
  )
}

function ChargesContent(ctx) {
  const service = useAnalyticsService()
  const { dataset, range } = ctx
  const loadSummary = useCallback(
    () => service.getChargeSummary({ dataset, from: range.from, to: range.to }),
    [service, dataset, range.from, range.to],
  )
  const load = useCallback(
    (r) =>
      service.getChargeAttempts({
        dataset: r.dataset,
        from: r.from,
        to: r.to,
        page: r.page,
        pageSize: r.pageSize,
        sortBy: r.sortBy,
        sortOrder: r.sortOrder,
        search: r.search,
        phone: r.sensitive.phone,
        service: asEnum(SERVICES, r.params.service),
        status: asEnum(CHARGE_STATUSES, r.params.status),
        method: asEnum(CHARGE_METHODS, r.params.method),
        subscriptionId: r.params.subscriptionId,
        transactionId: r.params.transactionId,
        userId: r.params.userId,
      }),
    [service],
  )

  return (
    <>
      <SummaryStrip title="Charge əməliyyatları üzrə xülasə" items={SUMMARY} load={loadSummary} from={range.from} to={range.to} refreshToken={ctx.refreshToken} />
      <DetailList
        ctx={ctx}
        caption="Charge əməliyyatları cədvəli"
        searchPlaceholder="ID və ya telefon"
        fields={FIELDS}
        columns={COLUMNS}
        rowKey={(c) => c.transactionId}
        sortKeys={CHARGE_SORT_KEYS}
        defaultSort="chargedAt"
        dateSortKeys={['chargedAt']}
        load={load}
        exportSpec={EXPORT}
      />
    </>
  )
}
