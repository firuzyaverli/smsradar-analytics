import { dayBoundsUtc } from '../../utils/dates'

/**
 * Independent daily statistics straight from the raw access history and charges (spec v2.2
 * PART 3 §1). Deliberately does NOT use periods.js / lifecycle.js, so the lifecycle numbers can
 * be reconciled against a second computation.
 */
export function lifecycleDailyStats(ds, service, date) {
  const { start, end } = dayBoundsUtc(date)
  const dayStart = start.getTime()
  const cutoff = end.getTime()

  const activeUsers = new Set()
  const byUser = new Map()
  for (const i of ds.intervals) {
    if (i.service !== service || i.startMs >= cutoff) continue
    if (i.endMs === null || i.endMs > cutoff) activeUsers.add(i.userId)
    let list = byUser.get(i.userId)
    if (!list) byUser.set(i.userId, (list = []))
    list.push(i)
  }

  // Activation = an interval start not covered by any other interval of the user (a new period).
  let activations = 0
  let deactivations = 0
  for (const list of byUser.values()) {
    for (const i of list) {
      const covered = list.some((o) => o !== i && o.startMs < i.startMs && (o.endMs === null || o.endMs >= i.startMs))
      const tie = list.some((o) => o !== i && o.startMs === i.startMs && list.indexOf(o) < list.indexOf(i))
      if (!covered && !tie && i.startMs >= dayStart && i.startMs < cutoff) activations += 1
      if (i.endMs !== null && i.endMs >= dayStart && i.endMs < cutoff) {
        const continued = list.some((o) => o !== i && o.startMs <= i.endMs && (o.endMs === null || o.endMs > i.endMs))
        const later = list.some((o) => o !== i && o.endMs === i.endMs && list.indexOf(o) > list.indexOf(i))
        if (!continued && !later) deactivations += 1
      }
    }
  }

  let successfulCharges = 0
  let failedCharges = 0
  const chargedSubscriptions = new Set()
  for (const c of ds.charges) {
    if (c.service !== service || c.chargedAtMs < dayStart || c.chargedAtMs >= cutoff) continue
    if (c.status === 'SUCCESS') {
      successfulCharges += 1
      chargedSubscriptions.add(c.subscriptionId)
    } else if (c.status === 'FAILED') failedCharges += 1
  }

  const registrations = ds.users.filter((u) => u.registeredAtMs >= dayStart && u.registeredAtMs < cutoff).length

  return {
    date,
    activeUsers: activeUsers.size,
    registrations,
    activations,
    deactivations,
    successfulCharges,
    failedCharges,
    uniqueChargedSubscriptions: chargedSubscriptions.size,
  }
}
