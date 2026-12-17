import { ChartColumn, Rss } from 'lucide-react'

/**
 * Shared KPI card look (Ümumi panel cards, page summaries): soft white card, a tinted icon
 * tile on the left, the big number with its label, and a faint radar watermark on the right.
 */

/** Static class strings (Tailwind only sees literal classes). */
const TONE_CLASSES = {
  blue: 'bg-[#eaf1fe] text-[#3b7cf4]',
  teal: 'bg-[#e6f4f0] text-[#13a07f]',
  orange: 'bg-[#fdeee3] text-[#f2711c]',
  red: 'bg-[#fdebee] text-[#df4561]',
  amber: 'bg-[#fdf5df] text-[#f0b400]',
  violet: 'bg-[#f0ecfd] text-[#7b5ce5]',
}

/** Dot colour of a tone (breakdown rows). */
export const TONE_DOT = {
  blue: 'bg-[#3b7cf4]',
  teal: 'bg-[#13a07f]',
  orange: 'bg-[#f2711c]',
  red: 'bg-[#df4561]',
  amber: 'bg-[#f0b400]',
  violet: 'bg-[#7b5ce5]',
}

export const KPI_TONES = ['blue', 'teal', 'orange', 'red', 'amber', 'violet']

export const KPI_CARD_CLASS =
  'relative isolate flex h-full flex-col overflow-hidden rounded-2xl bg-card p-5 shadow-[0_2px_10px_rgba(16,24,40,0.06)]'

export function KpiIcon({ icon: Icon = ChartColumn, tone }) {
  return (
    <span className={`inline-flex size-14 shrink-0 items-center justify-center rounded-2xl ${TONE_CLASSES[tone]}`} aria-hidden="true">
      <Icon size={26} strokeWidth={2.25} />
    </span>
  )
}

/** Faint corner wedge with radar arcs, behind the content. */
export function KpiWatermark() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 -z-10 w-28">
      <span className="absolute inset-0 bg-[linear-gradient(135deg,transparent_55%,#f4f5f7_55%)]" />
      <Rss size={64} strokeWidth={2.5} className="absolute top-1/2 right-5 -translate-y-1/2 rotate-[-90deg] text-[#eceef1]" />
    </span>
  )
}

/** Icon + big number + label row used by every KPI card. */
export function KpiHead({
  icon,
  tone,
  value,
  label,
  valueAttr,
  busy,
  caption,
}

) {
  return (
    <div className="flex items-center gap-4">
      <KpiIcon icon={icon} tone={tone} />
      <div className="min-w-0">
        <p className="text-card-value leading-tight font-bold text-text-primary tabular-nums" data-value={valueAttr} aria-busy={busy || undefined}>
          {value}
        </p>
        {/* the whole label, on as many lines as it needs — never cut off (17.12.2026) */}
        <p className="text-body leading-snug break-words text-text-secondary">{label}</p>
        {caption && <p className="text-caption leading-snug text-text-secondary/80">{caption}</p>}
      </div>
    </div>
  )
}
