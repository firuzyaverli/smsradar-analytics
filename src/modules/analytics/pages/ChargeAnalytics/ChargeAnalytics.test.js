import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createTestService, renderApp } from '@/test/renderApp'
import { downloadXlsx } from '../../excel/download'
import { CHARGE_METHODS } from '../../registry/enums'
import { methodsChartData } from './'

vi.mock('../../excel/download', () => ({ downloadXlsx: vi.fn() }))

const PATH = '/analytics/charge-analytics?from=2026-11-01&to=2026-11-30'
const num = (t) => Number((t ?? '').replace(/\D/g, ''))

describe('Charge analitikası page (user, 13.12.2026)', () => {
  it('menu item; a method card = the users who paid with it (not payments), and opens exactly them', async () => {
    const service = createTestService()
    renderApp({ path: PATH, service })
    expect(await screen.findByRole('heading', { name: 'Charge analitikası', level: 1 })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Charge analitikası/ }).some((a) => a.getAttribute('href') === '/analytics/charge-analytics')).toBe(true)
    await waitFor(() => expect(document.querySelector('[data-card="BANK_CARD"]')).not.toBeNull())
    const { methods, users } = (await service.getChargeMethodSummary({ dataset: 'demo', from: '2026-11-01', to: '2026-11-30' })).data
    for (const m of CHARGE_METHODS) {
      const card = document.querySelector(`[data-card="${m}"]`)
      expect(num(card.querySelector('.text-card-value').textContent), m).toBe(methods[m].users)
      expect(card.textContent).toMatch(/ödəyən istifadəçilər/)
      expect(card.textContent).toMatch(/payı: \d+,\d%/)
      expect(card.textContent).not.toContain('AZN')
      fireEvent.click(card)
      const dialog = await screen.findByRole('dialog')
      expect(num((await within(dialog).findByTestId('drill-total')).textContent), m).toBe(methods[m].users)
      fireEvent.keyDown(document.activeElement, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
    // an arrow on every clickable card head, the tree's too
    expect(document.querySelector('[data-card="users"] [data-open-arrow]')).not.toBeNull()
    // users tree: the four parts = the paying users
    const tree = document.querySelector('[data-card="users"]')
    const parts = [...tree.querySelectorAll('[data-total-part]')].map((li) => Number(li.querySelector('[data-value]').dataset.value))
    expect(parts).toHaveLength(4)
    expect(parts.reduce((a, b) => a + b, 0)).toBe(users.total)
    expect(Number(tree.querySelector('[data-value]').dataset.value)).toBe(users.total)
    expect(tree.textContent).toContain('Yalnız SMSRadar virtual balans')
    expect(tree.textContent).not.toMatch(/\d\.\d%/)
    expect(screen.getByRole('link', { name: 'Ödənişlərin siyahısı' }).getAttribute('href')).toBe('/analytics/charges?from=2026-11-01&to=2026-11-30&status=SUCCESS')
  }, 30_000)

  it('service tabs: Hamısı by default; a tab is in the URL and changes the numbers', async () => {
    const { router } = renderApp({ path: PATH })
    const all = await screen.findByRole('tab', { name: 'Hamısı', selected: true })
    expect(all).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[data-card="BANK_CARD"] .text-card-value')).not.toBeNull())
    const before = num(document.querySelector('[data-card="BANK_CARD"] .text-card-value').textContent)
    fireEvent.click(screen.getByRole('tab', { name: 'Premium' }))
    await waitFor(() => expect(router.state.location.search).toContain('service=PREMIUM'))
    await waitFor(() => expect(num(document.querySelector('[data-card="BANK_CARD"] .text-card-value')?.textContent)).toBeLessThan(before))
    expect(within(document.querySelector('[data-card="BANK_CARD"]')).getByText('Kartla ödəyən istifadəçilər')).toBeInTheDocument()
  }, 30_000)

  it('Avto hesabat tab: its own payers per method; the link opens its payments (user, 21.12.2026)', async () => {
    const service = createTestService()
    renderApp({ path: `${PATH}&service=AUTO_REPORT`, service })
    expect(await screen.findByRole('tab', { name: 'Avto hesabat', selected: true })).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[data-card="BANK_CARD"]')).not.toBeNull())
    const { methods, users } = (await service.getChargeMethodSummary({ dataset: 'demo', from: '2026-11-01', to: '2026-11-30', service: 'AUTO_REPORT' })).data
    expect(users.total).toBeGreaterThan(0)
    for (const m of CHARGE_METHODS) expect(num(document.querySelector(`[data-card="${m}"] .text-card-value`).textContent), m).toBe(methods[m].users)
    expect(screen.getByRole('link', { name: 'Ödənişlərin siyahısı' }).getAttribute('href')).toBe('/analytics/charges?from=2026-11-01&to=2026-11-30&service=AUTO_REPORT&status=SUCCESS')
  }, 30_000)

  it('says which month of the chart is not over (user, 21.12.2026)', async () => {
    renderApp({ path: '/analytics/charge-analytics' })
    expect(await screen.findByText('Dekabr 2026: ay davam edir, sütun 03.12.2026 tarixinədəkdir.')).toBeInTheDocument()
  }, 30_000)

  it('without analytics.view_details the method cards are not links', async () => {
    renderApp({ path: PATH, permissions: ['analytics.view'] })
    await waitFor(() => expect(document.querySelector('[data-card="BANK_CARD"]')).not.toBeNull())
    expect(document.querySelector('button[data-card]')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Ödənişlərin siyahısı' })).toBeNull()
    expect(document.querySelector('[data-card="users"] button')).toBeNull()
  }, 30_000)

  it('the users card and each of its four parts open their users (count = the number)', async () => {
    renderApp({ path: PATH })
    await waitFor(() => expect(document.querySelector('[data-card="users"] button')).not.toBeNull())
    const buttons = [...document.querySelectorAll('[data-card="users"] button')]
    expect(buttons).toHaveLength(5)
    for (const button of buttons) {
      fireEvent.click(button)
      const dialog = await screen.findByRole('dialog')
      expect(num((await within(dialog).findByTestId('drill-total')).textContent)).toBe(Number(button.querySelector('[data-value]').dataset.value))
      fireEvent.keyDown(document.activeElement, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    }
  }, 30_000)

  it('the users list exports every row with full phones', async () => {
    renderApp({ path: PATH })
    const button = await screen.findByRole('button', { name: /^Yalnız kart hesabı: .*siyahını aç/ })
    const count = Number(button.querySelector('[data-value]').dataset.value)
    fireEvent.click(button)
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByTestId('drill-total')
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /Excel export/ }))
    })
    await waitFor(() => expect(downloadXlsx).toHaveBeenCalledTimes(1), { timeout: 8000 })
    const [bytes, fileName] = vi.mocked(downloadXlsx).mock.calls[0]
    expect(fileName).toBe('smsradar-odenis-eden-istifadeciler_BANK_CARD_2026-11-01_2026-11-30.xlsx')
    const mod = await import('exceljs')
    const wb = new (mod.default ?? mod).Workbook()
    await wb.xlsx.load(bytes)
    const sheet = wb.getWorksheet('Ödəniş edən istifadəçilər')
    expect(sheet.rowCount).toBe(count + 1)
    expect(sheet.getRow(1).getCell(2).value).toBe('Mobil')
    expect(String(sheet.getRow(2).getCell(2).value)).toMatch(/^994\d{9}$/)
  }, 30_000)

  it('chart model: three separate columns per month (users overlap, never stacked); the distinct total in the tooltip', () => {
    const data = methodsChartData([
      { month: '2026-10', partial: false, total: 8, VIRTUAL_BALANCE: 2, MOBILE_BALANCE: 3, BANK_CARD: 5 },
      { month: '2026-11', partial: true, total: 4, VIRTUAL_BALANCE: 1, MOBILE_BALANCE: 1, BANK_CARD: 2 },
    ])
    expect(data.groups.map((g) => g.id)).toEqual(CHARGE_METHODS)
    expect(data.series.map((s) => s.id)).toEqual(CHARGE_METHODS)
    expect(data.table.rows[0]).toEqual([data.titles[0], '2', '3', '5', '8'])
    expect(data.tooltip(0).at(-1)).toMatchObject({ name: 'Ödəniş edən istifadəçilər', value: '8' })
    expect(data.notes).toEqual([null, 'Ay hələ bitməyib'])
  })
})

describe('Charge analitikası — title', () => {
  it('browser tab: "<Səhifə adı> · SMSRadar Analytics"', async () => {
    renderApp({ path: PATH })
    await waitFor(() => expect(document.title).toBe('Charge analitikası · SMSRadar Analytics'))
  })
})
