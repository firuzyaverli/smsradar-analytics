import { ChevronRight } from 'lucide-react'
import { LIFECYCLE_CATEGORY_COLORS } from '../../../charts/palette'
import { KPI_CARD_CLASS, KpiHead } from '../../../components'
import { formatNumber, formatShare } from '../../../utils/format'

/** Dot colours of the trees' parts. */
const PART_COLORS = {
  active: LIFECYCLE_CATEGORY_COLORS.userBase.ACTIVE,
  noBalance: LIFECYCLE_CATEGORY_COLORS.userBase.NEVER_PAID,
  deactivated: LIFECYCLE_CATEGORY_COLORS.userBase.FORMER,
  NEVER_SUBSCRIBED: LIFECYCLE_CATEGORY_COLORS.userBase.NEVER_SUBSCRIBED,
  UNKNOWN: LIFECYCLE_CATEGORY_COLORS.userBase.UNKNOWN,
  activeFirst: LIFECYCLE_CATEGORY_COLORS.userBase.ACTIVE,
  returningActive: LIFECYCLE_CATEGORY_COLORS.userBase.ACTIVE,
  onceInactive: LIFECYCLE_CATEGORY_COLORS.userBase.FORMER,
  multiInactive: LIFECYCLE_CATEGORY_COLORS.userBase.FORMER,
  neverActive: LIFECYCLE_CATEGORY_COLORS.userBase.NEVER_PAID,
}

/**
 * The whole card is clickable (user, 12.12.2026: "karta klikləyin"): a click anywhere outside its
 * part buttons opens the head's list. Keyboard users keep the head button itself.
 */
export function wholeCardClick(headAction) {
  if (!headAction) return {}
  return {
    onClick: (e) => {
      if (!e.target.closest('button, a')) headAction()
    },
    'data-clickable': '',
  }
}
const CLICKABLE_CLASS = 'cursor-pointer'

/** The head of a card that opens a list: the same arrow as on every other clickable card. */
export function ClickableHead({ children }) {
  return (
    <span className="flex items-start justify-between gap-2">
      {children}
      <ChevronRight size={18} className="mt-1 shrink-0 text-text-secondary" aria-hidden="true" data-open-arrow />
    </span>
  )
}

/**
 * A head card with body cards inside (user, 09.12.2026): the head number on the left; on
 * the right its parts — single rows (`leaves`) and optionally one group (its own number + its parts
 * inside). `footer` = a note under the parts (the group's, or the card's when there is no group).
 * Every level sums to the level above; every number opens its list (`drill` params).
 * Item = { id, label, note, count, drill, attrs, dot? }.
 */
export function TreeCard({ dataCard, head, heading, leaves, group, footer, canDrill, onDrill }) {
  const action = (item) => (canDrill && item.count > 0 && item.drill ? () => onDrill(item.drill) : null)
  const row = (item, share, attrs) =>
    breakdownRow({
      key: item.id,
      label: item.label,
      note: item.note,
      count: item.count,
      shareText: item.shareText ?? share,
      dot: item.dot ?? PART_COLORS[item.id],
      action: action(item),
      actionLabel: `${item.actionLabel ?? item.label}: ${formatNumber(item.count)} — siyahını aç`,
      attrs: { ...attrs, ...item.attrs },
    })
  const shownLeaves = leaves.filter((l) => !l.optional || l.count > 0)
  const headView = <KpiHead icon={head.icon} tone={head.tone} value={formatNumber(head.count)} valueAttr={String(head.count)} label={head.label} caption={head.caption} />
  const headAction = action(head)
  const groupView = group && (
    <>
      <span className="flex min-w-0 items-start gap-2">
        <group.icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block text-body font-semibold text-text-primary">{group.label}</span>
          <span className="block text-caption text-text-secondary">{group.note}</span>
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-section-title font-bold tabular-nums text-text-primary" data-value={group.count}>
          {formatNumber(group.count)}
        </span>
        <span className="block text-caption text-text-secondary">{formatShare(group.count, head.count)}</span>
      </span>
    </>
  )
  const groupAction = group && action(group)
  const groupHeadClass = 'flex w-full items-center justify-between gap-3 rounded-[var(--radius-control)] px-1 py-1 text-left'
  return (
    <section aria-label={head.label} className={`${KPI_CARD_CLASS} ${headAction ? CLICKABLE_CLASS : ''}`} data-card={dataCard} {...wholeCardClick(headAction)}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="lg:w-64 lg:shrink-0">
          {headAction ? (
            <button type="button" onClick={headAction} aria-label={`${head.label}: ${formatNumber(head.count)} — siyahını aç`} className="-m-2 block w-[calc(100%+1rem)] rounded-xl p-2 text-left hover:bg-neutral-bg/60">
              <ClickableHead>{headView}</ClickableHead>
            </button>
          ) : (
            headView
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="mb-2 text-caption font-semibold text-text-secondary">{heading}</h2>
          <ul className="grid grid-cols-1 gap-2 xl:grid-cols-4">
            {shownLeaves.map((l) => row(l, formatShare(l.count, head.count), { 'data-total-part': l.id }))}
            {group && (
              <li data-total-part={group.id} {...group.attrs} className="rounded-[var(--radius-control)] border border-border p-2 xl:col-span-3">
                {groupAction ? (
                  <button type="button" onClick={groupAction} aria-label={`${group.label}: ${formatNumber(group.count)} — siyahını aç`} className={`${groupHeadClass} hover:bg-neutral-bg`}>
                    {groupView}
                  </button>
                ) : (
                  <div className={groupHeadClass}>{groupView}</div>
                )}
                {group.partsTotal && (
                  // the parts are counted in another unit (subscriptions of these users)
                  <ul className="mt-2 border-t border-border pt-2" data-parts-total={group.partsTotal.count}>
                    {row({ id: 'partsTotal', ...group.partsTotal }, null, {})}
                  </ul>
                )}
                <ul className={`mt-2 grid grid-cols-1 gap-2 ${group.parts.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
                  {group.parts.map((p) => row(p, formatShare(p.count, group.partsTotal?.count ?? group.count), { 'data-subscribed-part': p.id }))}
                </ul>
                {group.footer && <p className="mt-2 px-1 text-caption text-text-secondary">{group.footer}</p>}
              </li>
            )}
          </ul>
          {footer && <p className="mt-2 px-1 text-caption text-text-secondary">{footer}</p>}
        </div>
      </div>
    </section>
  )
}

/** One breakdown row (label + note, count + share of `total`); a button when it opens a list. */
export function breakdownRow({ key, label, note, count, total, shareText, dot, action, actionLabel, attrs }) {
  const rowClass = 'flex w-full items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border px-3 py-2 text-left'
  const content = (
    <>
      <span className="flex min-w-0 items-start gap-2">
        {dot && <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: dot }} aria-hidden="true" />}
        <span className="min-w-0">
          <span className="block text-body text-text-primary">{label}</span>
          <span className="block text-caption text-text-secondary">{note}</span>
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-section-title font-bold tabular-nums text-text-primary" data-value={count}>
          {formatNumber(count)}
        </span>
        <span className="block text-caption text-text-secondary">{shareText ?? formatShare(count, total)}</span>
      </span>
    </>
  )
  return (
    <li key={key} {...attrs}>
      {action && count > 0 ? (
        <button type="button" onClick={action} aria-label={actionLabel} className={`${rowClass} hover:bg-neutral-bg`}>
          {content}
        </button>
      ) : (
        <div className={rowClass}>{content}</div>
      )}
    </li>
  )
}
