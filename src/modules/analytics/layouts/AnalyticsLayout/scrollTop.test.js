import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from '@/test/renderApp'

let y = 0
const userScroll = (to) => {
  y = to
  fireEvent.scroll(window)
}
beforeEach(() => {
  y = 0
  vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => y)
  vi.spyOn(window, 'scrollTo').mockImplementation((_x, to) => {
    // a page behind the loader is too short to scroll
    y = document.querySelector('[data-loading-gate="loading"]') ? 0 : to
    fireEvent.scroll(window)
  })
})
afterEach(() => vi.restoreAllMocks())

const openAnalytics = async (router) => {
  fireEvent.click(screen.getAllByRole('link', { name: 'Abunəlik analitikası' })[0])
  await waitFor(() => expect(router.state.location.pathname).toBe('/analytics/subscription-analytics'))
}
const loaded = () => waitFor(() => expect(document.querySelector('[data-loading-gate="loading"]')).toBeNull(), { timeout: 15_000 })

describe('where a page opens (BUG-15, IMP-01, 17.12.2026)', () => {
  it('the menu opens a section from its top; Back returns to the place left, once the page is loaded', async () => {
    const { router } = renderApp({ path: '/analytics/dashboard' })
    await loaded()
    userScroll(1800)
    await openAnalytics(router)
    await waitFor(() => expect(y).toBe(0))
    await loaded()
    userScroll(700)
    await act(() => router.navigate(-1))
    await waitFor(() => expect(router.state.location.pathname).toBe('/analytics/dashboard'))
    await loaded()
    await waitFor(() => expect(y).toBe(1800))
    // Forward: the place in the other section
    await act(() => router.navigate(1))
    await loaded()
    await waitFor(() => expect(y).toBe(700))
    // the menu again: the top, not the remembered place
    fireEvent.click(screen.getAllByRole('link', { name: 'Ümumi panel' })[0])
    await waitFor(() => expect(router.state.location.pathname).toBe('/analytics/dashboard'))
    await loaded()
    await waitFor(() => expect(y).toBe(0))
  }, 60_000)

  it('a tab or a filter (the same page) does not move the page', async () => {
    const { router } = renderApp({ path: '/analytics/subscription-analytics' })
    await loaded()
    userScroll(300)
    await act(() => router.navigate('?service=EXAM'))
    await loaded()
    expect(y).toBe(300)
  }, 30_000)
})
