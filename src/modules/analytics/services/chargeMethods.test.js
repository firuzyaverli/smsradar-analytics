import { beforeAll, describe, expect, it } from 'vitest'
import { CHARGE_METHODS, SERVICES } from '../registry/enums'
import { createTestService } from '@/test/renderApp'

/** Charge analitikası (user, 13.12.2026): successful payments by money source. */
const MONTH = { dataset: 'demo', from: '2026-11-01', to: '2026-11-30' }
let svc

beforeAll(() => {
  svc = createTestService()
})

describe('Charge analitikası — payments by method', () => {
  it('methods sum to the total; users split into exactly one part; total = the Charges list (Uğurlu)', async () => {
    for (const service of [undefined, ...SERVICES]) {
      const { total, methods, users } = (await svc.getChargeMethodSummary({ ...MONTH, service })).data
      const tag = service ?? 'Hamısı'
      expect(total.payments, tag).toBeGreaterThan(0)
      expect(CHARGE_METHODS.reduce((n, m) => n + methods[m].payments, 0), tag).toBe(total.payments)
      expect(CHARGE_METHODS.reduce((n, m) => n + methods[m].amount, 0), tag).toBe(total.amount)
      expect(CHARGE_METHODS.reduce((n, m) => n + users.onlyOne[m], 0) + users.several, tag).toBe(users.total)
      // a method's users overlap only through "several methods"
      expect(CHARGE_METHODS.reduce((n, m) => n + methods[m].users, 0), tag).toBeGreaterThanOrEqual(users.total)
      for (const m of CHARGE_METHODS) expect(methods[m].users, `${tag} ${m}`).toBeGreaterThanOrEqual(users.onlyOne[m])
      // the card = the Ödəniş cəhdləri list with that method + Uğurlu over the same days
      const all = (await svc.getChargeSummary({ ...MONTH })).data
      if (!service) expect(total.payments).toBe(all.successful)
      for (const m of CHARGE_METHODS) {
        const list = (await svc.getChargeAttempts({ ...MONTH, service, method: m, status: 'SUCCESS', page: 1, pageSize: 1 })).data
        expect(list.total, `${tag} ${m}`).toBe(methods[m].payments)
      }
    }
  })

  it('every method is used; services split the Hamısı numbers', async () => {
    const all = (await svc.getChargeMethodSummary(MONTH)).data
    for (const m of CHARGE_METHODS) expect(all.methods[m].payments, m).toBeGreaterThan(0)
    const parts = await Promise.all(SERVICES.map(async (service) => (await svc.getChargeMethodSummary({ ...MONTH, service })).data))
    for (const m of CHARGE_METHODS) expect(parts.reduce((n, p) => n + p.methods[m].payments, 0), m).toBe(all.methods[m].payments)
  })

  it('month by month: the last 12 months; each month = the summary of that month', async () => {
    const { months } = (await svc.getChargeMethodMonthly({ dataset: 'demo', to: MONTH.to })).data
    expect(months.length).toBeGreaterThan(0)
    expect(months.length).toBeLessThanOrEqual(12)
    expect(months.at(-1).month).toBe('2026-11')
    const nov = months.at(-1)
    const s = (await svc.getChargeMethodSummary(MONTH)).data
    for (const m of CHARGE_METHODS) expect(nov[m], m).toBe(s.methods[m].payments)
    expect(nov.total).toBe(s.total.payments)
    expect(nov.partial).toBe(false)
  })

  it('IMPORTED has no charges: unavailable, never demo numbers', async () => {
    expect((await svc.getChargeMethodSummary({ ...MONTH, dataset: 'imported' })).availability).toBe('UNAVAILABLE')
  })
})
