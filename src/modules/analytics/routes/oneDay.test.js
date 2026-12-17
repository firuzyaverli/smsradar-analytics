import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/renderApp'
import { DEMO_REFERENCE_DATE } from '../utils/datePresets'
import { addDays, formatDisplayDate } from '../utils/dates'

/**
 * User, 10.12.2026: after midnight the Ümumi panel showed today, but Abunəliklər and Abunəlik
 * analitikası stayed on yesterday — the tab's remembered filters and a card link kept yesterday's
 * date. Every page must open on the same day (today) unless a date is chosen today.
 */
const KEY = 'smsradar-analytics:filters:v2:'
const TODAY = DEMO_REFERENCE_DATE
const YESTERDAY = addDays(TODAY, -1)

describe('one day on every page: nothing from yesterday comes back', () => {
  it('Abunəliklər: filters remembered yesterday (yesterday = "today" then) are not restored → today', async () => {
    sessionStorage.setItem(`${KEY}subscriptions`, `from=${YESTERDAY}&to=${TODAY}&service=VEHICLES`) // old format
    const { router } = renderApp({ path: '/analytics/subscriptions' })
    await waitFor(() => expect(document.querySelector('[data-summary="total"]')?.textContent).toContain(`${formatDisplayDate(TODAY)} vəziyyəti`))
    expect(router.state.location.search).not.toContain('to=')
    sessionStorage.setItem(`${KEY}subscriptions`, `${YESTERDAY}|to=${TODAY}&service=VEHICLES`) // saved on another day
    const again = renderApp({ path: '/analytics/subscriptions' })
    await waitFor(() => expect(again.router.state.location.search).toBe(''))
  })

  it('Abunəlik analitikası: nothing remembered is restored → today, the first tab', async () => {
    sessionStorage.setItem(`${KEY}lifecycle`, `${YESTERDAY}|service=VEHICLES&asOf=${YESTERDAY}`)
    renderApp({ path: '/analytics/subscription-analytics' })
    await waitFor(() => expect(screen.getByLabelText('Vəziyyət tarixi')).toHaveValue(formatDisplayDate(TODAY)))
    sessionStorage.setItem(`${KEY}lifecycle`, `${TODAY}|service=EXAM`)
    const { router } = renderApp({ path: '/analytics/subscription-analytics' })
    await waitFor(() => expect(screen.getAllByLabelText('Vəziyyət tarixi').at(-1)).toHaveValue(formatDisplayDate(TODAY)))
    expect(router.state.location.search).toBe('')
  })

  it('Ümumi panel card links carry no date on the default range (the target opens on today itself)', async () => {
    renderApp({ path: '/analytics/dashboard' })
    const link = await waitFor(() => {
      const a = document.querySelector('a[data-card="vehicles"][href]')
      expect(a).not.toBeNull()
      return a
    })
    expect(link.getAttribute('href')).toBe('/analytics/subscriptions?service=VEHICLES')
  })
})
