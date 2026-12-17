import {
  CarFront,
  ChevronRight,
  CirclePlus,
  CreditCard,
  Crown,
  FileSearch,
  GraduationCap,
  IdCard,
  Lock,
  Sparkles,
  Ticket,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react'
import { Link } from 'react-router'
import { STATUS_COLORS } from '../../charts/palette'
import { formatNumber } from '../../utils/format'
import { KPI_CARD_CLASS, KpiHead, KpiWatermark } from '../KpiCard'

/** Icon and colour of each Ümumi panel card. */
const CARD_LOOK = {
  vehicles: { icon: CarFront, tone: 'blue' },
  premium: { icon: Crown, tone: 'amber' },
  exam: { icon: GraduationCap, tone: 'violet' },
  licenses: { icon: IdCard, tone: 'teal' },
  card_customers: { icon: CreditCard, tone: 'blue' },
  lottery: { icon: Ticket, tone: 'orange' },
  premium_exam: { icon: Sparkles, tone: 'violet' },
  auto_report: { icon: FileSearch, tone: 'red' },
  users_total: { icon: Users, tone: 'violet' },
  new_users: { icon: UserPlus, tone: 'teal' },
  vehicle_additions: { icon: CirclePlus, tone: 'blue' },
  activated: { icon: TrendingUp, tone: 'teal' },
  deactivated: { icon: TrendingDown, tone: 'red' },
}
/** Breakdown dot from the one status palette, by the part's meaning: Balans yoxdur orange; Deaktiv / Silinən / Uğursuz red; Aktiv / Uğurlu green. */
export function breakdownColorOf(label) {
  if (/Balans yoxdur/i.test(label)) return STATUS_COLORS.NO_BALANCE
  if (/deaktiv|silin|uğursuz/i.test(label)) return STATUS_COLORS.DEACTIVATED
  return STATUS_COLORS.ACTIVE
}

/**
 * Ümumi panel card (spec §10). The big number is the card's total (the last value: Ümumi / Cəmi);
 * multi-value cards list the parts under it. null → "—" + reason, a real 0 → "0".
 */
export function StatCard({ card, detailsAllowed }) {
  const look = CARD_LOOK[card.id] ?? { icon: undefined, tone: 'blue' }
  const main = card.values.at(-1)
  const parts = card.values.slice(0, -1)
  const body = (
    <>
      <KpiWatermark />
      <div className="flex items-start justify-between gap-2">
        <KpiHead icon={look.icon} tone={look.tone} value={formatNumber(main?.value)} label={card.title} valueAttr={main?.label} />
        {card.link &&
          (detailsAllowed ? (
            <ChevronRight size={18} className="mt-1 shrink-0 text-text-secondary" aria-hidden="true" />
          ) : (
            <Lock size={16} className="mt-1 shrink-0 text-text-secondary" aria-hidden="true" />
          ))}
      </div>
      {main?.note && <p className="mt-2 text-caption text-text-secondary">{main.note}</p>}
      {parts.length > 0 && (
        <dl className="mt-4 flex flex-col gap-1.5 border-t border-border pt-3">
          {parts.map((v) => (
            <div key={v.label} className="flex items-baseline justify-between gap-3">
              <dt className="inline-flex items-center gap-2 text-caption text-text-secondary">
                <span className="size-2 shrink-0 rounded-full" style={{ background: breakdownColorOf(v.label) }} data-dot={v.label} aria-hidden="true" />
                {v.label}
              </dt>
              <dd className="text-right">
                <span className="text-body font-semibold text-text-primary tabular-nums" data-value={v.label}>
                  {formatNumber(v.value)}
                </span>
                {/* a reason already given for the whole card is not repeated on each part */}
                {v.note && v.note !== main?.note && <span className="block text-caption text-text-secondary">{v.note}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mt-auto pt-3 text-caption text-text-secondary">{card.period}</p>
    </>
  )

  if (card.link && detailsAllowed) {
    const summary = card.values.map((v) => `${v.label} ${formatNumber(v.value)}`).join(', ')
    return (
      <Link to={card.link} data-card={card.id} aria-label={`${card.title} · ${summary} — ətraflı bax`} className={`${KPI_CARD_CLASS} outline-offset-2 hover:shadow-[0_4px_16px_rgba(16,24,40,0.10)]`}>
        {body}
      </Link>
    )
  }
  return (
    <article
      data-card={card.id}
      aria-label={card.title}
      aria-disabled={card.link ? true : undefined}
      title={card.link ? 'Detallara baxmaq üçün icazəniz yoxdur' : undefined}
      className={KPI_CARD_CLASS}
    >
      {body}
    </article>
  )
}
