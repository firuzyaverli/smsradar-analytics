import { RotateCw } from 'lucide-react'

/** Refresh re-reads the service; it never regenerates mock data and keeps the filters. */
export function RefreshButton({ onRefresh, loading }) {
  return (
    <button
      type="button"
      onClick={onRefresh}
      disabled={loading}
      aria-label="Məlumatları yenilə"
      title="Yenilə"
      className="inline-flex size-10 items-center justify-center rounded-[var(--radius-control)] border border-border bg-card text-text-secondary hover:bg-neutral-bg disabled:opacity-60"
    >
      <RotateCw size={18} className={loading ? 'animate-spin' : undefined} aria-hidden="true" />
    </button>
  )
}
