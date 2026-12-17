/**
 * Page numbers to show: first, last, current ±1, with gaps null. Up to 7 pages all are shown, and
 * a gap of a single page shows that page — "1 2 3 4", never "1 2 … 4" (user, 12.12.2026).
 */
export function pageWindow(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages))
  const sorted = [...wanted].sort((a, b) => a - b)
  const out = []
  for (const p of sorted) {
    const prev = out[out.length - 1]
    if (typeof prev === 'number' && p - prev === 2) out.push(prev + 1)
    else if (typeof prev === 'number' && p - prev > 2) out.push(null)
    out.push(p)
  }
  return out
}

export function pageCount(total, pageSize) {
  return Math.max(1, Math.ceil(total / pageSize))
}
