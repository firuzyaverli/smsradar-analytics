import { describe, expect, it } from 'vitest'
import { buildStatusDonut } from './series'
import { donutTable } from './tables'

describe('buildStatusDonut', () => {
  it('omits zero statuses and keeps the fixed order', () => {
    const d = buildStatusDonut({ INACTIVE: 4, ACTIVE: 10, PENDING: 0 }, 'SUCCESS')
    expect(d.labels).toEqual(['Aktiv', 'Deaktiv'])
    expect(d.values).toEqual([10, 4])
  })
  it('Gözləmədə is merged into Balans yoxdur, Ləğv edilib into Deaktiv', () => {
    const d = buildStatusDonut({ ACTIVE: 10, PENDING: 2, NO_BALANCE: 3, INACTIVE: 4, CANCELLED: 5 }, 'SUCCESS')
    // SMSRadar has no "Naməlum" status: only Aktiv, Balans yoxdur, Deaktiv
    expect(d.labels).toEqual(['Aktiv', 'Balans yoxdur', 'Deaktiv'])
    expect(d.values).toEqual([10, 5, 9])
    expect(d.labels).not.toContain('Gözləmədə')
    expect(d.labels).not.toContain('Ləğv edilib')
  })
  it('null distribution → UNAVAILABLE', () => expect(buildStatusDonut(null, 'UNAVAILABLE').availability).toBe('UNAVAILABLE'))
  it('all zero → EMPTY', () => expect(buildStatusDonut({ ACTIVE: 0 }, 'EMPTY').availability).toBe('EMPTY'))
})

describe('table views', () => {
  it('donut table', () => {
    expect(donutTable(buildStatusDonut({ ACTIVE: 3 }, 'SUCCESS')).rows).toEqual([['Aktiv', '3']])
  })
})
