import { screen, waitFor, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTestService, renderApp } from '@/test/renderApp'

afterEach(() => vi.restoreAllMocks())
const loaded = () => waitFor(() => expect(document.querySelector('[data-loading-gate="loading"]')).toBeNull(), { timeout: 15_000 })

describe('answers a page cannot draw (17.12.2026)', () => {
  it.each(['PREMIUM', 'VEHICLES'])('%s: no month in the answer → the chart cards say so, the page stays', async (svc) => {
    const service = createTestService()
    const real = service.getChartTrend
    vi.spyOn(service, 'getChartTrend').mockImplementation(async (q) => {
      const r = await real.call(service, q)
      return { ...r, data: { ...r.data, months: [] } }
    })
    renderApp({ path: `/analytics/subscription-analytics?service=${svc}`, service })
    await loaded()
    await waitFor(() => expect(screen.getAllByText('Bu tarix intervalı üzrə məlumat mövcud deyil').length).toBeGreaterThan(1))
    expect(screen.queryByText('Səhifə açıla bilmədi.')).toBeNull()
    await waitFor(() => expect(screen.queryByText('Yüklənir…')).toBeNull(), { timeout: 10_000 })
  }, 30_000)

  it('a page that fails is replaced by an error card; the menu still opens the other pages', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const service = createTestService()
    vi.spyOn(service, 'getChartTrend').mockImplementation(async () => ({ availability: 'SUCCESS', data: { months: [{}] } }))
    renderApp({ path: '/analytics/subscription-analytics', service })
    await screen.findByText('Səhifə açıla bilmədi.', {}, { timeout: 15_000 })
    await loaded()
    expect(document.title).toContain('Səhifə açıla bilmədi')
    expect(screen.getByRole('button', { name: /Yenidən cəhd et/ })).toBeVisible()
    fireEvent.click(screen.getAllByRole('link', { name: 'Ümumi panel' })[0])
    await loaded()
    await waitFor(() => expect(screen.queryByText('Səhifə açıla bilmədi.')).toBeNull())
    expect(screen.getByRole('heading', { level: 1, name: 'Ümumi panel' })).toBeVisible()
  }, 30_000)
})
