/**
 * Chart colors (spec §10) with validated ORDER (dataviz validate_palette.js, light surface):
 * - Line (active / inactive / total): green↔red CVD ΔE 7.2 → legal only with secondary
 *   encoding, so "inactive" is always dashed and every chart has a legend + table view.
 * - Charge stack SUCCESS → FAILED (a charge took the money or not; no other status exists)
 *   (spec order put them adjacent: normal-vision ΔE 10.6 FAIL).
 * - Donut ring ACTIVE → PENDING → NO_BALANCE → INACTIVE → CANCELLED → UNKNOWN (wrap included)
 *   passes CVD (≥ 9.8) and normal-vision (≥ 17.2). Grays are intentional neutral states;
 *   #94A3B8 is below 3:1 contrast → table view + labels provide relief.
 */
/**
 * The ONE source of status colors (user, 13.12.2026): Aktiv green, Balans yoxdur orange,
 * Deaktiv / Silinən red — status labels, Ümumi panel breakdowns, donut and analytics trees.
 */
export const STATUS_COLORS = { ACTIVE: '#0A8F73', NO_BALANCE: '#D97706', DEACTIVATED: '#DC5555' }

/** Color of a raw status (subscription, vehicle or charge): Gözləmədə = Balans yoxdur; Ləğv / Silinən / Uğursuz = red. */
export function statusColorOf(status) {
  if (status === 'ACTIVE' || status === 'SUCCESS') return STATUS_COLORS.ACTIVE
  if (status === 'NO_BALANCE' || status === 'PENDING') return STATUS_COLORS.NO_BALANCE
  if (status === 'INACTIVE' || status === 'CANCELLED' || status === 'DELETED' || status === 'FAILED') return STATUS_COLORS.DEACTIVATED
  return '#94A3B8'
}

export const SERIES_COLORS = {
  active: STATUS_COLORS.ACTIVE,
  inactive: STATUS_COLORS.DEACTIVATED,
  total: '#4389D2',
  pending: STATUS_COLORS.NO_BALANCE,
  unknown: '#94A3B8',
}

export const CHARGE_STACK_ORDER = ['SUCCESS', 'FAILED']

/** Charge analitikası: the three money sources (not status colors — none of them is good or bad). */
export const CHARGE_METHOD_COLORS = { VIRTUAL_BALANCE: '#7C3AED', MOBILE_BALANCE: '#0D9488', BANK_CARD: '#2563EB' }

export const CHARGE_STATUS_COLORS = {
  SUCCESS: SERIES_COLORS.active,
  FAILED: SERIES_COLORS.inactive,
}

/**
 * Donut slices: statuses the business treats as one are merged —
 * Gözləmədə counts as Balans yoxdur, Ləğv edilib as Deaktiv (deactivated = deleted).
 */
export const DONUT_STATUS_GROUPS = [
  ['ACTIVE', ['ACTIVE']],
  ['NO_BALANCE', ['NO_BALANCE', 'PENDING']],
  ['INACTIVE', ['INACTIVE', 'CANCELLED']],
]

/** NO_BALANCE and CANCELLED have no spec color; chosen to pass the validator (see above). */
export const SUBSCRIPTION_STATUS_COLORS = {
  ACTIVE: SERIES_COLORS.active,
  PENDING: STATUS_COLORS.NO_BALANCE,
  NO_BALANCE: STATUS_COLORS.NO_BALANCE,
  INACTIVE: STATUS_COLORS.DEACTIVATED,
  CANCELLED: STATUS_COLORS.DEACTIVATED,
  UNKNOWN: SERIES_COLORS.unknown,
}

/**
 * Abunəlik analitikası. Validated (dataviz validate_palette.js, light): user-base ring
 * ACTIVE → NEVER → FORMER → UNKNOWN (CVD ≥ 8.2, normal ≥ 21.0); composition ring
 * FIRST_PERIOD → RETURNING → UNKNOWN (CVD 14.2, normal 16.0); single-hue bars with a neutral
 * "Naməlum" bar (CVD 24.7, normal 27.4). The neutral is below 3:1 contrast and reads gray on
 * purpose → every chart names its categories (axis / legend) and has a table view.
 */
export const LIFECYCLE_UNKNOWN_COLOR = '#CBD5E1'
export const LIFECYCLE_CATEGORY_COLORS = {
  userBase: { ACTIVE: SERIES_COLORS.active, NEVER_PAID: STATUS_COLORS.NO_BALANCE, NEVER_SUBSCRIBED: '#8B5CF6', FORMER: SERIES_COLORS.inactive, UNKNOWN: LIFECYCLE_UNKNOWN_COLOR },
}

/**
 * Month-flow charts (Abunəlik analitikası, 06.12.2026). Ordered buckets take one ramp light →
 * dark: blue (OKLCH hue 255) for users becoming active, red-orange (hue 35) for users who
 * deactivated. L evenly spaced from 0.775 (2.03:1 on white) down; dataviz validate_palette.js
 * --ordinal PASS for 5, 7 and 8 steps of both (every adjacent ΔL ≥ 0.06).
 */
const ORDINAL_RAMPS = {
  blue: {
    3: ['#83B9FE', '#3784E1', '#0554A3'],
    5: ['#83B9FE', '#519EFD', '#3784E1', '#196BC6', '#0554A3'],
    7: ['#83B9FE', '#5CA4FD', '#428FED', '#2C7BD7', '#1367C1', '#0054A7', '#044486'],
    8: ['#83B9FE', '#5DA4FE', '#4390EE', '#2E7DD9', '#1769C4', '#0557AA', '#03478C', '#02376F'],
  },
  orange: {
    3: ['#FD967C', '#D2593B', '#982604'],
    5: ['#FD967C', '#EE7254', '#D2593B', '#B63F21', '#982604'],
    7: ['#FD967C', '#F47859', '#DE6345', '#C74F32', '#B13A1C', '#9B2400', '#7D1D02'],
    8: ['#FD967C', '#F5785A', '#DF6547', '#C95133', '#B43D1F', '#9F2804', '#831E01', '#681500'],
  },
}

/** n ordered steps (n ≤ 8) of a ramp: the smallest validated size with room, its first n steps. */
export function ordinalColors(n, hue = 'blue') {
  const size = [3, 5, 7, 8].find((s) => s >= n) ?? 8
  return ORDINAL_RAMPS[hue][size].slice(0, n)
}

/**
 * Month-flow categories (validate_palette.js light PASS: registered violet ↔ new blue ΔE 15.3;
 * green ↔ red CVD 7.2 → legal with secondary encoding: they are separate columns, named in the
 * legend, the chips and the table).
 */
export const FLOW_COLORS = {
  REGISTERED: '#6A4CE2',
  NEW: SERIES_COLORS.total,
  RETURNING: SERIES_COLORS.active,
  DEACTIVATED: SERIES_COLORS.inactive,
}

/**
 * Stop reasons — the "Deaktiv olan" stack of the main monthly chart, beside Qeydiyyatdan keçən
 * (violet), Yeni (blue), Qayıdan (green). The full series order validate_palette.js light PASS
 * (adjacent normal-vision ≥ 15.3; green ↔ red CVD 7.2 sit in different columns and are named in
 * the legend, chips and table). Yellow and pink are below 3:1 → the same relief.
 * OTHER / UNKNOWN stay empty in real data → neutral.
 */
export const END_REASON_COLORS = {
  USER_CANCELLED: '#DC5555',
  NO_BALANCE: '#F2A600',
  ADMIN_DEACTIVATED: '#EE7FAC',
  OTHER: '#94A3B8',
  UNKNOWN: LIFECYCLE_UNKNOWN_COLOR,
}

/**
 * Ümumi panel: every card's chart has its own hue (user request 08.12.2026 — "hamısı eyni
 * rəngdədir"), close to the card's icon tone. Two-part charts stack the hue's strong shade
 * (Aktiv) under its light shade (Deaktiv); the light shades are below 3:1 → legend + table view
 * give the relief. Avto hesabat keeps a meaning pair: Uğurlu green, Uğursuz rose.
 */
export const CARD_CHART_COLORS = {
  // Aktiv, Balans yoxdur, Deaktiv (a darker shade; Avtomobillər has no Deaktiv part)
  vehicles: ['#2563EB', '#93C5FD'],
  premium: ['#D97706', '#FCD34D', '#78350F'],
  exam: ['#7C3AED', '#C4B5FD', '#4C1D95'],
  licenses: ['#0D9488', '#5EEAD4', '#134E4A'],
  card_customers: ['#0284C7', '#7DD3FC'],
  lottery: ['#EA580C'],
  premium_exam: ['#C026D3'],
  auto_report: ['#059669', '#F43F5E'],
  users_total: ['#4F46E5', '#A5B4FC'],
  new_users: ['#65A30D'],
  vehicle_additions: ['#0891B2'],
  activated: ['#16A34A'],
  deactivated: ['#DC2626'],
}
