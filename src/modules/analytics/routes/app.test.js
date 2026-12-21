import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createTestService, renderApp } from '@/test/renderApp'
import { MESSAGES } from '../registry/labels'

const search = (router) => router.state.location.search

describe('routes and layout', () => {
  it('redirects / to the dashboard', async () => {
    const { router } = renderApp({ path: '/' })
    await screen.findByRole('heading', { name: 'Ümumi panel' })
    expect(router.state.location.pathname).toBe('/analytics/dashboard')
  })

  it.each([
    ['/analytics/dashboard', 'Ümumi panel'],
    ['/analytics/users', 'Ümumi statistika'],
    ['/analytics/subscription-analytics', 'Abunəlik analitikası'],
  ])('%s opens with the active sidebar item', async (path, title) => {
    renderApp({ path })
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
    const active = screen.getAllByRole('link', { current: 'page' })
    expect(active.length).toBeGreaterThan(0)
    expect(active.every((a) => a.getAttribute('href')?.startsWith(path))).toBe(true)
  })

  it.each([
    ['/analytics/charges', 'Charge əməliyyatları', 'Charge analitikası'],
    ['/analytics/vehicles', 'Avtomobillər', 'Ümumi panel'],
  ])('%s still opens by URL, has no sidebar item of its own; its section is selected (14.12.2026)', async (path, title, section) => {
    renderApp({ path })
    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument()
    const current = screen.queryAllByRole('link', { current: 'page' })
    expect(current.length).toBeGreaterThan(0)
    expect(current.every((a) => a.textContent === section || a.getAttribute('aria-label') === section)).toBe(true)
    expect(screen.queryByRole('link', { name: title })).toBeNull()
  })

  it('unknown routes show 404, no extra sections exist', async () => {
    renderApp({ path: '/analytics/finance' })
    expect(await screen.findByRole('heading', { name: MESSAGES.notFound })).toBeInTheDocument()
  })

  it('/analytics/statistics (old Gündəlik statistika) redirects to Ümumi statistika', async () => {
    const { router } = renderApp({ path: '/analytics/statistics' })
    expect(await screen.findByRole('heading', { name: 'Ümumi statistika' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/analytics/users')
    expect(screen.queryByRole('link', { name: 'Gündəlik statistika' })).toBeNull()
  })

  it.each(['/analytics/dashboard', '/analytics/events', '/analytics/vehicles'])(
    '%s: nothing chosen — the fields show the applied DEMO interval up to 03.12.2026 (not in the URL), regardless of the real date',
    async (path) => {
      const { router } = renderApp({ path, now: new Date('2027-06-15T10:00:00Z') })
      expect(await screen.findByLabelText('Başlanğıc tarix')).toBeInTheDocument()
      expect(screen.queryByText('Cari gün — ilkin məlumat')).toBeNull()
      expect(screen.getByLabelText('Başlanğıc tarix')).toHaveValue('01.01.2026')
      expect(screen.getByLabelText('Son tarix')).toHaveValue('03.12.2026')
      expect(screen.getByLabelText('Son tarix')).toHaveAttribute('data-default')
      expect(screen.queryByRole('button', { name: 'Son tarix — təmizlə' })).toBeNull()
      expect(screen.getByLabelText('Tarix seçimi')).toHaveValue('')
      expect(screen.getByLabelText('Tarix seçimi').selectedOptions[0].text).toBe('Bütün dövr')
      expect(screen.queryByRole('button', { name: 'Tarixləri sıfırla' })).toBeNull()
      expect(search(router)).toBe('')
    },
  )

  it('each date can be cleared on its own; "Sıfırla" clears both', async () => {
    const { router } = renderApp({ path: '/analytics/dashboard?from=2026-11-01&to=2026-11-30' })
    await screen.findByRole('heading', { name: 'Ümumi panel' })
    expect(screen.getByLabelText('Tarix seçimi')).toHaveValue('custom')
    fireEvent.click(screen.getByRole('button', { name: 'Başlanğıc tarix — təmizlə' }))
    await waitFor(() => expect(search(router)).toBe('?to=2026-11-30'))
    expect(screen.getByLabelText('Başlanğıc tarix')).toHaveValue('01.01.2026') // the applied start
    expect(screen.getByLabelText('Son tarix')).toHaveValue('30.11.2026')
    fireEvent.click(screen.getByRole('button', { name: 'Tarixləri sıfırla' }))
    await waitFor(() => expect(search(router)).toBe(''))
    expect(screen.getByLabelText('Son tarix')).toHaveValue('03.12.2026')
    expect(screen.getByLabelText('Tarix seçimi')).toHaveValue('')
  })

  it('invalid URL parameters are replaced by defaults', async () => {
    const { router } = renderApp({ path: '/analytics/dashboard?from=2026-02-30&to=x&dataset=evil&perm=admin' })
    await screen.findByRole('heading', { name: 'Ümumi panel' })
    await waitFor(() => expect(search(router)).toBe(''))
  })
})

describe('IMPORTED dataset states', () => {
  it('empty IMPORTED shows the import empty state, no invented range', async () => {
    renderApp({ path: '/analytics/dashboard?dataset=imported' })
    expect(await screen.findByText(MESSAGES.importedEmpty)).toBeInTheDocument()
    expect(screen.getByLabelText('Başlanğıc tarix')).toHaveValue('')
  })

  it('IMPORTED with empty fields covers the whole dataset; partial days show the banner', async () => {
    const service = createTestService()
    await service.importDailyMetrics(
      [
        { date: '2026-11-01', metricKey: 'vehicles_total', value: 1352491 },
        { date: '2026-11-03', metricKey: 'vehicles_total', value: 1351592 },
        { date: '2026-11-05', metricKey: 'auto_report_total', value: 0 },
      ],
      { policy: 'keep' },
    )
    renderApp({ path: '/analytics/dashboard?dataset=imported', service })
    // 01.11–05.11: 02.11 and 04.11 have no values → partial
    expect(await screen.findByText(MESSAGES.partialRange)).toBeInTheDocument()
    expect(screen.getByLabelText('Başlanğıc tarix')).toHaveValue('01.11.2026')
    expect(screen.getByLabelText('Son tarix')).toHaveValue('05.11.2026')
    expect(screen.getByLabelText('Tarix seçimi')).toHaveValue('')
  })

  it('IMPORTED detail pages are unavailable', async () => {
    const service = createTestService()
    await service.importDailyMetrics([{ date: '2026-11-01', metricKey: 'exam_total', value: 1 }], { policy: 'keep' })
    renderApp({ path: '/analytics/charges?dataset=imported', service })
    expect(await screen.findByText(MESSAGES.detailUnavailableForDataset)).toBeInTheDocument()
  })

  it('a manually chosen range without data is not changed', async () => {
    const service = createTestService()
    await service.importDailyMetrics([{ date: '2026-11-01', metricKey: 'exam_total', value: 1 }], { policy: 'keep' })
    const { router } = renderApp({ path: '/analytics/dashboard?dataset=imported&from=2026-10-01&to=2026-10-05', service })
    // The month charts are not computed from Excel (it has no events).
    expect((await screen.findAllByText(MESSAGES.metricUnavailableForDataset)).length).toBeGreaterThan(0)
    expect(search(router)).toBe('?dataset=imported&from=2026-10-01&to=2026-10-05')
  })
})

describe('header', () => {
  it('shows only the product title — no dataset switcher, no user name', async () => {
    renderApp()
    await screen.findByRole('heading', { name: 'Ümumi panel' })
    const header = document.querySelector('header')
    expect(header?.textContent).toContain('Analytics')
    expect(screen.queryByLabelText('Məlumat mənbəyi')).toBeNull()
    expect(screen.queryByText('Demo admin')).toBeNull()
  })
})

describe('date preset picker', () => {
  const pick = (value) => fireEvent.change(screen.getByLabelText('Tarix seçimi'), { target: { value } })
  const visibleOptions = () =>
    [...(screen.getByLabelText('Tarix seçimi')).options].filter((o) => !o.hidden).map((o) => o.text)

  it('offers only Bu gün, Dünən, Son 7 gün, Cari ay', async () => {
    renderApp({ path: '/analytics/dashboard' })
    await screen.findByRole('heading', { name: 'Ümumi panel' })
    expect(visibleOptions()).toEqual(['Bu gün', 'Dünən', 'Son 7 gün', 'Cari ay'])
  })

  it('"Cari ay" applies 01.12–03.12 and stays selected', async () => {
    const { router } = renderApp({ path: '/analytics/dashboard' })
    await screen.findByRole('heading', { name: 'Ümumi panel' })
    pick('currentMonth')
    // "to" = the last included day: today
    await waitFor(() => expect(search(router)).toBe('?from=2026-12-01&to=2026-12-03'))
    expect(screen.getByLabelText('Tarix seçimi')).toHaveValue('currentMonth')
  })

  it('a range typed in the from/to fields shows "Xüsusi interval" (not selectable)', async () => {
    renderApp({ path: '/analytics/dashboard?from=2026-11-03&to=2026-11-09' })
    await screen.findByRole('heading', { name: 'Ümumi panel' })
    expect(screen.getByLabelText('Tarix seçimi')).toHaveValue('custom')
    const custom = [...(screen.getByLabelText('Tarix seçimi')).options].find((o) => o.value === 'custom')
    expect(custom).toMatchObject({ text: 'Xüsusi interval', disabled: true, hidden: true })
  })

  /**
   * The page loads take longer than the loader's minimum time (400 ms), so they are still running
   * right after the navigation — without it a slow machine can finish them inside act() and the
   * loader is already gone when the test looks.
   */
  const slowService = () => {
    const service = createTestService()
    for (const method of ['getDailyMetrics', 'getUserRegistrations']) {
      const real = service[method].bind(service)
      service[method] = async (q) => {
        const res = await real(q)
        await new Promise((resolve) => setTimeout(resolve, 600))
        return res
      }
    }
    return service
  }

  it('section switch: one page loader until every load of the page is done (no card / chart loaders after it)', async () => {
    const { router } = renderApp({ service: slowService() })
    const hidden = () => document.querySelector('main [inert]')
    const busy = () => document.querySelectorAll('main [aria-busy="true"], main [data-state="LOADING"]').length
    await waitFor(() => expect(hidden()).toBeNull(), { timeout: 15_000 })
    await act(() => router.navigate('/analytics/users'))
    expect(hidden()).not.toBeNull()
    expect(screen.getByText('Səhifə yüklənir…')).toBeInTheDocument()
    await waitFor(() => expect(hidden()).toBeNull(), { timeout: 15_000 })
    expect(busy()).toBe(0)
    expect(screen.getByRole('heading', { name: 'Ümumi statistika', level: 1 })).toBeInTheDocument()
  }, 30_000)

  it('A → B → A quickly: the page opened again waits for its own loads too', async () => {
    const { router } = renderApp({ service: slowService() })
    const hidden = () => document.querySelector('main [inert]')
    const busy = () => document.querySelectorAll('main [aria-busy="true"], main [data-state="LOADING"]').length
    await waitFor(() => expect(hidden()).toBeNull(), { timeout: 15_000 })
    await act(() => router.navigate('/analytics/users'))
    await act(() => router.navigate('/analytics/dashboard'))
    expect(hidden()).not.toBeNull()
    await waitFor(() => expect(hidden()).toBeNull(), { timeout: 15_000 })
    expect(busy()).toBe(0)
  }, 30_000)

  it('a URL without parameters opens the standard view: nothing comes back from an earlier visit (user, 13.12.2026)', async () => {
    const { router } = renderApp({ path: '/analytics/subscription-analytics?service=EXAM' })
    await screen.findByRole('tab', { name: 'İmtahan', selected: true })
    await act(() => router.navigate('/analytics/dashboard'))
    await act(() => router.navigate('/analytics/subscription-analytics'))
    await screen.findByRole('tab', { name: 'Premium', selected: true })
    expect(search(router)).toBe('')
  })
})
