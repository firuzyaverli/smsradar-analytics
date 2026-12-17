import { describe, expect, it } from 'vitest'
import { STATUS_COLORS, statusColorOf, SUBSCRIPTION_STATUS_COLORS } from '../../charts/palette'
import { breakdownColorOf } from '../StatCard'

describe('one source of status colors (user, 13.12.2026)', () => {
  it('Aktiv green, Balans yoxdur orange, Deaktiv / Silinən red — on labels, the donut and the Ümumi panel', () => {
    expect(statusColorOf('ACTIVE')).toBe(STATUS_COLORS.ACTIVE)
    for (const s of ['NO_BALANCE', 'PENDING']) expect(statusColorOf(s), s).toBe(STATUS_COLORS.NO_BALANCE)
    for (const s of ['INACTIVE', 'CANCELLED', 'DELETED']) expect(statusColorOf(s), s).toBe(STATUS_COLORS.DEACTIVATED)
    expect(SUBSCRIPTION_STATUS_COLORS.NO_BALANCE).toBe(STATUS_COLORS.NO_BALANCE)
    expect(SUBSCRIPTION_STATUS_COLORS.INACTIVE).toBe(STATUS_COLORS.DEACTIVATED)
    expect(breakdownColorOf('Balans yoxdur')).toBe(STATUS_COLORS.NO_BALANCE)
    for (const l of ['Deaktiv', 'Silinən', 'Silinmiş istifadəçilər', 'Kartı silinmiş', 'Uğursuz']) expect(breakdownColorOf(l), l).toBe(STATUS_COLORS.DEACTIVATED)
    for (const l of ['Aktiv abunəliklər', 'Aktiv kart', 'Uğurlu']) expect(breakdownColorOf(l), l).toBe(STATUS_COLORS.ACTIVE)
  })
})
