import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createTestService, renderApp } from '@/test/renderApp'
import { CHARGE_METHODS } from '../../registry/enums'
import { methodsChartData } from './'

const PATH = '/analytics/charge-analytics?from=2026-11-01&to=2026-11-30'
const num = (t) => Number((t ?? '').replace(/\D/g, ''))

describe('Charge analitikası page (user, 13.12.2026)', () => {
  it('menu item; total + 3 method cards + users tree; the cards sum to the total; a card opens its list', async () => {
    const service = createTestService()
    const { router } = renderApp({ path: PATH, service })
    expect(await screen.findByRole('heading', { name: 'Charge analitikası', level: 1 })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Charge analitikası/ }).some((a) => a.getAttribute('href') === '/analytics/charge-analytics')).toBe(true)
    await waitFor(() => expect(document.querySelector('[data-card="BANK_CARD"]')).not.toBeNull())
    const value = (id) => num(document.querySelector(`[data-card="${id}"] .text-card-value`)?.textContent)
    const total = value('total')
    expect(total).toBeGreaterThan(0)
    expect(CHARGE_METHODS.reduce((n, m) => n + value(m), 0)).toBe(total)
    // users tree: the four parts = the paying users
    const tree = document.querySelector('[data-card="users"]')
    const parts = [...tree.querySelectorAll('[data-total-part]')].map((li) => Number(li.querySelector('[data-value]').dataset.value))
    expect(parts).toHaveLength(4)
    expect(parts.reduce((a, b) => a + b, 0)).toBe(Number(tree.querySelector('[data-value]').dataset.value))

    const card = document.querySelector('[data-card="BANK_CARD"]')
    expect(card.getAttribute('href')).toBe('/analytics/charges?from=2026-11-01&to=2026-11-30&status=SUCCESS&method=BANK_CARD')
    const cardValue = value('BANK_CARD')
    fireEvent.click(card)
    await waitFor(() => expect(router.state.location.pathname).toBe('/analytics/charges'))
    const range = await screen.findByText(/^1–\d[\d\s]* \/ /)
    expect(num(range.textContent.split('/')[1])).toBe(cardValue)
  }, 30_000)

  it('service tabs: Hamısı by default; a tab is in the URL and changes the numbers', async () => {
    const { router } = renderApp({ path: PATH })
    const all = await screen.findByRole('tab', { name: 'Hamısı', selected: true })
    expect(all).toBeInTheDocument()
    await waitFor(() => expect(document.querySelector('[data-card="total"] .text-card-value')).not.toBeNull())
    const before = num(document.querySelector('[data-card="total"] .text-card-value').textContent)
    fireEvent.click(screen.getByRole('tab', { name: 'Premium' }))
    await waitFor(() => expect(router.state.location.search).toContain('service=PREMIUM'))
    await waitFor(() => expect(num(document.querySelector('[data-card="total"] .text-card-value')?.textContent)).toBeLessThan(before))
    expect(within(document.querySelector('[data-card="BANK_CARD"]')).getByText('Kart hesabı')).toBeInTheDocument()
  }, 30_000)

  it('without analytics.view_details the method cards are not links', async () => {
    renderApp({ path: PATH, permissions: ['analytics.view'] })
    await waitFor(() => expect(document.querySelector('[data-card="BANK_CARD"]')).not.toBeNull())
    expect(document.querySelector('a[data-card]')).toBeNull()
  }, 30_000)

  it('chart model: one stacked column per month, a part per method, the share in the tooltip', () => {
    const data = methodsChartData([
      { month: '2026-10', partial: false, total: 10, VIRTUAL_BALANCE: 2, MOBILE_BALANCE: 3, BANK_CARD: 5 },
      { month: '2026-11', partial: true, total: 4, VIRTUAL_BALANCE: 1, MOBILE_BALANCE: 1, BANK_CARD: 2 },
    ])
    expect(data.series.map((s) => s.id)).toEqual(CHARGE_METHODS)
    expect(data.table.rows[0].slice(0, 2)).toEqual([data.titles[0], '10'])
    expect(data.tooltip(0).map((r) => r.value)).toContain('50,0%')
    expect(data.notes).toEqual([null, 'Ay hələ bitməyib'])
  })
})

describe('Charge analitikası after the full test (user, 13.12.2026)', () => {
  it('shares: az-AZ comma, the three cards sum to 100,0%; "Yalnız SMSRadar …" keeps the capitals; the total card opens the Uğurlu list', async () => {
    const { router } = renderApp({ path: PATH })
    await waitFor(() => expect(document.querySelector('[data-card="BANK_CARD"]')).not.toBeNull())
    const shares = CHARGE_METHODS.map((m) => document.querySelector(`[data-card="${m}"] [data-value="Ödənişlərin payı"]`).textContent)
    for (const s of shares) expect(s).toMatch(/^\d+,\d%$/)
    expect(shares.reduce((n, s) => n + Number(s.replace(/[,%]/g, '')), 0)).toBe(1000)
    const tree = document.querySelector('[data-card="users"]')
    expect(tree.textContent).toContain('Yalnız SMSRadar virtual balans')
    expect(tree.textContent).not.toMatch(/\d\.\d%/)

    const total = document.querySelector('[data-card="total"]')
    expect(total.tagName).toBe('A')
    expect(total.getAttribute('href')).toBe('/analytics/charges?from=2026-11-01&to=2026-11-30&status=SUCCESS')
    const value = num(total.querySelector('.text-card-value').textContent)
    fireEvent.click(total)
    await waitFor(() => expect(router.state.location.pathname).toBe('/analytics/charges'))
    const range = await screen.findByText(/^1–\d[\d\s]* \/ /)
    expect(num(range.textContent.split('/')[1])).toBe(value)
  }, 30_000)

  it('browser tab: "<Səhifə adı> · SMSRadar Analytics"', async () => {
    renderApp({ path: PATH })
    await waitFor(() => expect(document.title).toBe('Charge analitikası · SMSRadar Analytics'))
  })
})
