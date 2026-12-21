import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/renderApp'

/** User, 14.12.2026: pages opened from cards show their section; a 404 shows none. */
// the rail and the mobile menu are both rendered: one entry per section
const selected = () => [...new Set([...document.querySelectorAll('nav[aria-label="Analitika bölmələri"] a[aria-current="page"]')].map((a) => a.getAttribute('href')))]

describe('sidebar: the section of the page', () => {
  it.each([
    ['/analytics/events', '/analytics/dashboard'],
    ['/analytics/vehicles', '/analytics/dashboard'],
    ['/analytics/charges', '/analytics/charge-analytics'],
    ['/analytics/users', '/analytics/users'],
  ])('%s → %s', async (path, section) => {
    renderApp({ path })
    await waitFor(() => expect(selected()).toEqual([section]))
  })

  it('Abunəliklər is removed (user, 21.12.2026): its old address is a 404', async () => {
    renderApp({ path: '/analytics/subscriptions?service=PREMIUM' })
    await screen.findByText(/tapılmadı/)
    expect(selected()).toEqual([])
  })

  it('404 under a section: nothing selected; the tab name has no trailing dot', async () => {
    renderApp({ path: '/analytics/users/123' })
    await screen.findByText(/tapılmadı/)
    expect(selected()).toEqual([])
    await waitFor(() => expect(document.title).toBe('Səhifə tapılmadı · SMSRadar Analytics'))
  })

  it('pagination: page numbers are grouped like every number (10 491)', async () => {
    renderApp({ path: '/analytics/charges?from=2026-01-01&to=2026-11-30&pageSize=10' })
    const nav = await screen.findByRole('navigation', { name: 'Səhifələr' })
    await waitFor(() => expect(nav.querySelectorAll('button[aria-label^="Səhifə "]').length).toBeGreaterThan(2))
    const last = [...nav.querySelectorAll('button[aria-label^="Səhifə "]')].at(-1)
    expect(Number(last.textContent.replace(/\D/g, ''))).toBeGreaterThan(999)
    expect(last.textContent).toMatch(/^\d{1,3}( \d{3})+$/)
  }, 30_000)
})

describe('a range starting before the data (user, 14.12.2026)', () => {
  it('Avtomobil əlavələri: the cards count the days with data, like the list, and say which', async () => {
    renderApp({ path: '/analytics/vehicles?from=2025-12-01&to=2026-01-10' })
    await waitFor(() => expect(document.querySelector('[data-summary-partial]')).not.toBeNull(), { timeout: 20_000 })
    expect(document.querySelector('[data-summary-partial]').textContent).toMatch(/^Məlumat \d{2}\.\d{2}\.\d{4} – 10\.01\.2026 günlərini əhatə edir; siyahı ilə eyni qeydlər sayılır$/)
    expect(document.querySelector('main').textContent).not.toContain('İnterval tam əhatə olunmayıb')
  }, 30_000)
})
