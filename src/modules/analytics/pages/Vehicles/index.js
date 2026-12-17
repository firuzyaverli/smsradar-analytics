import { CarFront, CirclePlus, Users } from 'lucide-react'
import { useCallback } from 'react'
import { StatusLabel } from '../../components'
import { PLATFORMS, VEHICLE_STATUSES } from '../../registry/enums'
import { ADDITION_TYPE_LABELS, PLATFORM_LABELS, VEHICLE_STATUS_LABELS } from '../../registry/labels'
import { useAnalyticsService } from '../../services/ServiceContext'
import { VEHICLE_SORT_KEYS } from '../../services/types'
import { DetailList, SummaryStrip } from '../detail'
import { asEnum, optionsOf } from '../detail/detailModel'
import { DateTime } from '../detail/format'
import { PageScaffold } from '../PageScaffold'

/** Full phone shown as digits only: 994501234567. */
const phoneDigits = (phone) => (phone ?? '').replace(/\D/g, '')

const FIELDS = [
  { kind: 'id', numeric: true, param: 'vehicleId', label: 'NV ID', placeholder: '182451' },
  { kind: 'id', numeric: true, param: 'userId', label: 'User ID', placeholder: '104821' },
  { kind: 'sensitive', name: 'phone', label: 'Mobil', placeholder: '0501234567' },
  { kind: 'sensitive', name: 'plate', label: 'DQN', placeholder: '77-RB-234' },
  // the status on the range's last day: Aktiv / Balans yoxdur (Gözləmədə too) / Silinən
  { kind: 'select', param: 'status', label: 'Status', options: optionsOf(VEHICLE_STATUSES, VEHICLE_STATUS_LABELS) },
  { kind: 'select', param: 'platform', label: 'Platforma', options: optionsOf(PLATFORMS, PLATFORM_LABELS) },
]

const COLUMNS = [
  { key: 'vehicleId', header: 'NV ID', sortKey: 'vehicleId', nowrap: true, render: (v) => v.vehicleId },
  { key: 'userId', header: 'User ID', sortKey: 'userId', nowrap: true, render: (v) => v.userId },
  { key: 'phone', header: 'Mobil', nowrap: true, render: (v) => phoneDigits(v.phone) },
  { key: 'plate', header: 'DQN', nowrap: true, render: (v) => v.plate },
  { key: 'subscriptionId', header: 'Subscription ID', nowrap: true, render: (v) => v.subscriptionId },
  { key: 'status', header: 'Status', sortKey: 'status', nowrap: true, render: (v) => <StatusLabel status={v.status} kind="vehicle" /> },
  { key: 'platform', header: 'Platforma', sortKey: 'platform', render: (v) => PLATFORM_LABELS[v.platform] },
  { key: 'addedAt', header: 'Əlavə tarixi', sortKey: 'addedAt', nowrap: true, render: (v) => <DateTime iso={v.addedAt} /> },
]

const EXPORT = {
  title: 'Avtomobillər',
  slug: 'avtomobiller',
  columns: [
    { header: 'NV ID', width: 12, type: 'id', value: (v) => v.vehicleId },
    { header: 'User ID', width: 12, type: 'id', value: (v) => v.userId },
    { header: 'Mobil', width: 16, value: (v) => phoneDigits(v.phone) },
    { header: 'DQN', width: 13, value: (v) => v.plate },
    { header: 'Subscription ID', width: 16, type: 'id', value: (v) => v.subscriptionId },
    { header: 'Status (son gün)', width: 20, value: (v) => VEHICLE_STATUS_LABELS[v.status] },
    { header: 'Platforma', width: 12, value: (v) => PLATFORM_LABELS[v.platform] },
    { header: 'Əlavə tarixi', width: 20, type: 'datetime', value: (v) => v.addedAt },
    { header: 'Əlavə növü', width: 14, value: (v) => ADDITION_TYPE_LABELS[v.additionType] },
    { header: 'Event ID', width: 22, type: 'id', value: (v) => v.eventId },
  ],
}

const SUMMARY = [
  { key: 'additions', label: 'Uğurlu NV əlavələri', icon: CirclePlus, tone: 'blue' },
  { key: 'uniqueUsers', label: 'Unikal əlavə edən istifadəçi', icon: Users, tone: 'teal' },
  { key: 'uniqueVehicles', label: 'Unikal Vehicle ID', icon: CarFront, tone: 'orange' },
]

export function VehiclesPage() {
  return (
    <PageScaffold page="vehicles" title="Avtomobillər">
      {(ctx) => <VehiclesContent {...ctx} />}
    </PageScaffold>
  )
}

function VehiclesContent(ctx) {
  const service = useAnalyticsService()
  const { dataset, range } = ctx
  const loadSummary = useCallback(
    () => service.getVehicleSummary({ dataset, from: range.from, to: range.to }),
    [service, dataset, range.from, range.to],
  )
  const load = useCallback(
    (r) =>
      service.getVehicleAdditions({
        dataset: r.dataset,
        from: r.from,
        to: r.to,
        page: r.page,
        pageSize: r.pageSize,
        sortBy: r.sortBy,
        sortOrder: r.sortOrder,
        search: r.search,
        phone: r.sensitive.phone,
        plate: r.sensitive.plate,
        platform: asEnum(PLATFORMS, r.params.platform),
        status: asEnum(VEHICLE_STATUSES, r.params.status),
        vehicleId: r.params.vehicleId,
        userId: r.params.userId,
      }),
    [service],
  )

  return (
    <>
      <SummaryStrip title="Avtomobillər üzrə xülasə" items={SUMMARY} load={loadSummary} from={range.from} to={range.to} refreshToken={ctx.refreshToken} />
      <DetailList
        ctx={ctx}
        caption="Avtomobil əlavələri cədvəli"
        searchPlaceholder="ID, telefon və ya DQN"
        fields={FIELDS}
        columns={COLUMNS}
        rowKey={(v) => v.eventId}
        sortKeys={VEHICLE_SORT_KEYS}
        defaultSort="addedAt"
        dateSortKeys={['addedAt']}
        load={load}
        exportSpec={EXPORT}
      />
    </>
  )
}
