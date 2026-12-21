import { beforeAll, describe, expect, it } from 'vitest'
import { PAID_SERVICES } from '../registry/autoReportMetrics'
import { CHARGE_METHODS } from '../registry/enums'
import { createTestService } from '@/test/renderApp'

/** Charge analitikası (user, 13.12.2026): successful payments by money source. */
const MONTH = { dataset: 'demo', from: '2026-11-01', to: '2026-11-30' }
let svc

beforeAll(() => {
  svc = createTestService()
})

describe('Charge analitikası — payments by method', () => {
  it('methods sum to the total; users split into exactly one part; total = the Charges list (Uğurlu)', async () => {
    for (const service of [undefined, ...PAID_SERVICES]) {
      const { total, methods, users } = (await svc.getChargeMethodSummary({ ...MONTH, service })).data
      const tag = service ?? 'Hamısı'
      expect(total.payments, tag).toBeGreaterThan(0)
      expect(CHARGE_METHODS.reduce((n, m) => n + methods[m].payments, 0), tag).toBe(total.payments)
      expect(CHARGE_METHODS.reduce((n, m) => n + methods[m].amount, 0), tag).toBe(total.amount)
      expect(CHARGE_METHODS.reduce((n, m) => n + users.onlyOne[m], 0) + users.several, tag).toBe(users.total)
      // a method's users overlap only through "several methods"
      expect(CHARGE_METHODS.reduce((n, m) => n + methods[m].users, 0), tag).toBeGreaterThanOrEqual(users.total)
      for (const m of CHARGE_METHODS) expect(methods[m].users, `${tag} ${m}`).toBeGreaterThanOrEqual(users.onlyOne[m])
      // = the Ödəniş cəhdləri list with that method + Uğurlu over the same days (Hamısı: + Avto hesabat)
      const all = (await svc.getChargeSummary({ ...MONTH })).data
      if (!service) expect(total.payments).toBe(all.successful)
      for (const m of CHARGE_METHODS) {
        const list = (await svc.getChargeAttempts({ ...MONTH, service, method: m, status: 'SUCCESS', page: 1, pageSize: 1 })).data
        expect(list.total, `${tag} ${m}`).toBe(methods[m].payments)
      }
    }
  })

  it('the users list of every part = its number on the card; rows match the part, full phones; search and paging', async () => {
    for (const service of [undefined, 'PREMIUM', 'AUTO_REPORT']) {
      const { users, total, methods } = (await svc.getChargeMethodSummary({ ...MONTH, service })).data
      const list = async (part, more) => (await svc.getChargeMethodUsers({ ...MONTH, service, part, page: 1, pageSize: 100_000, ...more })).data
      const all = await list('all')
      expect(all.total).toBe(users.total)
      expect(new Set(all.rows.map((r) => r.userId)).size).toBe(users.total)
      expect(all.rows.reduce((n, r) => n + r.payments, 0)).toBe(total.payments)
      for (const r of all.rows) expect(CHARGE_METHODS.reduce((n, m) => n + r[m], 0)).toBe(r.payments)
      for (const m of CHARGE_METHODS) {
        const only = await list(m)
        expect(only.total, m).toBe(users.onlyOne[m])
        expect(only.rows.every((r) => r[m] === r.payments)).toBe(true)
      }
      expect((await list('several')).total).toBe(users.several)
      for (const m of CHARGE_METHODS) {
        const used = await list(`WITH_${m}`)
        expect(used.total, m).toBe(methods[m].users)
        expect(used.rows.every((r) => r[m] > 0)).toBe(true)
      }

      const first = all.rows[0]
      expect(first.phone).toMatch(/^994\d{9}$/)
      expect((await list('all', { search: `0${first.phone.slice(3)}` })).rows.map((r) => r.userId)).toContain(first.userId)
      const page2 = await list('all', { page: 2, pageSize: 10, sortBy: 'payments' })
      const sorted = await list('all', { sortBy: 'payments' })
      expect(page2.rows).toEqual(sorted.rows.slice(10, 20))
      for (let i = 1; i < sorted.rows.length; i++) expect(sorted.rows[i].payments).toBeLessThanOrEqual(sorted.rows[i - 1].payments)
    }
  })

  it('every method is used; services split the Hamısı numbers', async () => {
    const all = (await svc.getChargeMethodSummary(MONTH)).data
    for (const m of CHARGE_METHODS) expect(all.methods[m].payments, m).toBeGreaterThan(0)
    const parts = await Promise.all(PAID_SERVICES.map(async (service) => (await svc.getChargeMethodSummary({ ...MONTH, service })).data))
    for (const m of CHARGE_METHODS) expect(parts.reduce((n, p) => n + p.methods[m].payments, 0), m).toBe(all.methods[m].payments)
  })

  it('Avto hesabat (user, 21.12.2026): its payments = the sold reports of the days, 3 / 6 AZN; Hamısı counts its users once', async () => {
    const reports = (await svc.getChargeMethodSummary({ ...MONTH, service: 'AUTO_REPORT' })).data
    const daily = (await svc.getAutoReportDaily({ dataset: 'demo', asOf: MONTH.to, month: '2026-11' })).data.days
    const sold = (pkg) => daily.reduce((n, d) => n + d.counts[`SUCCESS_${pkg}`], 0)
    expect(reports.total.payments).toBe(sold('AZN_3') + sold('AZN_6'))
    expect(reports.total.amount).toBe(3 * sold('AZN_3') + 6 * sold('AZN_6'))

    const list = async (service) => new Set((await svc.getChargeMethodUsers({ ...MONTH, service, part: 'all', page: 1, pageSize: 100_000 })).data.rows.map((r) => r.userId))
    const union = new Set()
    for (const service of PAID_SERVICES) for (const id of await list(service)) union.add(id)
    expect((await svc.getChargeMethodSummary(MONTH)).data.users.total).toBe(union.size)
    // days before the data (the charges start 01.01.2026) add no reports of their own
    const at = (from) => svc.getChargeMethodSummary({ dataset: 'demo', from, to: MONTH.to, service: 'AUTO_REPORT' })
    expect((await at('2025-01-01')).data).toEqual((await at('2026-01-01')).data)
  })

  it('month by month: the last 12 months; each month = the summary of that month', async () => {
    const { months } = (await svc.getChargeMethodMonthly({ dataset: 'demo', to: MONTH.to })).data
    expect(months.length).toBeGreaterThan(0)
    expect(months.length).toBeLessThanOrEqual(12)
    expect(months.at(-1).month).toBe('2026-11')
    const nov = months.at(-1)
    const s = (await svc.getChargeMethodSummary(MONTH)).data
    for (const m of CHARGE_METHODS) expect(nov[m], m).toBe(s.methods[m].users)
    expect(nov.total).toBe(s.users.total)
    expect(nov.partial).toBe(false)
    const reportMonth = (await svc.getChargeMethodMonthly({ dataset: 'demo', to: MONTH.to, service: 'AUTO_REPORT' })).data.months.at(-1)
    const reports = (await svc.getChargeMethodSummary({ ...MONTH, service: 'AUTO_REPORT' })).data
    for (const m of CHARGE_METHODS) expect(reportMonth[m], m).toBe(reports.methods[m].users)
    expect(reportMonth.total).toBe(reports.users.total)
  })

  it('IMPORTED has no charges: unavailable, never demo numbers', async () => {
    expect((await svc.getChargeMethodSummary({ ...MONTH, dataset: 'imported' })).availability).toBe('UNAVAILABLE')
    expect((await svc.getChargeMethodUsers({ ...MONTH, dataset: 'imported', part: 'all', page: 1, pageSize: 20 })).availability).toBe('UNAVAILABLE')
  })
})
