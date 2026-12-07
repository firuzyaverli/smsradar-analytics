/** Page numbers to show: first, last, current ±1, with gaps null. */
export function pageWindow(page, pages) {
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages))
  const sorted = [...wanted].sort((a, b) => a - b)
  const out = []
  for (const p of sorted) {
    const prev = out[out.length - 1]
    if (typeof prev === 'number' && p - prev > 1) out.push(null)
    out.push(p)
  }
  return out
}

export function pageCount(total, pageSize) {
  return Math.max(1, Math.ceil(total / pageSize))
}
