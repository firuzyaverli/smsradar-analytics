import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createTestService, renderApp } from '@/test/renderApp'

/**
 * Phase 5 cross-page consistency (spec §14 QA): the same range shows the same numbers on
 * Dashboard cards, Ümumi statistika (list and Set value) and the detail pages.
 */
const MONTH = 'from=2026-11-01&to=2026-11-30' // "to" = the last included day
const num = (text) => Number((text ?? '').replace(/\D/g, ''))

async function dashboardValues() {
  await waitFor(() => expect(document.querySelectorAll('[data-card]')).toHaveLength(12)) // Premium + İmtahan card hidden
  // single-value cards: the big number; multi-value cards: the value by its label
  const card = (id, label) =>
    num(document.querySelector(`[data-card="${id}"] ${label ? `[data-value="${label}"]` : '.text-card-value'}`)?.textContent)
  return {
    newUsers: card('new_users'),
    usersTotal: card('users_total'),
    additions: card('vehicle_additions'),
    activated: card('activated'),
    deactivated: card('deactivated'),
    premiumActive: card('premium', 'Aktiv abunəliklər'),
  }
}

/** Value the Set dialog would write for the current Ümumi statistika filters. */
async function setValue() {
  await screen.findByText(/^1–\d[\d\s]* \/ /)
  fireEvent.click(screen.getByRole('button', { name: 'Set' }))
  const dialog = await screen.findByRole('dialog', { name: 'Set — nəticəni Log-a yaz' })
  await waitFor(() => expect(num(within(dialog).getByTestId('set-value').textContent)).toBeGreaterThan(0))
  return num(within(dialog).getByTestId('set-value').textContent)
}

async function summaryValue(key) {
  await waitFor(() => expect(num(document.querySelector(`[data-summary="${key}"] .text-card-value`)?.textContent)).toBeGreaterThan(0))
  return num(document.querySelector(`[data-summary="${key}"] .text-card-value`)?.textContent)
}

async function listTotal() {
  const el = await screen.findByText(/^1–\d[\d\s]* \/ /)
  return num(el.textContent?.split('/')[1])
}

describe('cross-page consistency (DEMO, 01.11–30.11.2026)', () => {
  it('Dashboard = Ümumi statistika = detail summaries = detail list totals', async () => {
    const service = createTestService()

    renderApp({ path: `/analytics/dashboard?${MONTH}`, service })
    const dash = await dashboardValues()
    cleanup()

    // Ümumi statistika, Premium: Aktiv on 30.11 → Set writes the day's active Premium subscriptions
    renderApp({ path: `/analytics/users?regTo=2026-11-30&premium=ACTIVE`, service })
    expect(await setValue()).toBe(dash.premiumActive)
    cleanup()

    renderApp({ path: `/analytics/users?regFrom=2026-11-01&regTo=2026-11-30`, service })
    expect(await listTotal()).toBe(dash.newUsers)
    cleanup()

    // Ümumi istifadəçilər = everyone registered by the last day
    renderApp({ path: `/analytics/users?regTo=2026-11-30`, service })
    expect(dash.usersTotal).toBeGreaterThan(dash.newUsers)
    expect(await listTotal()).toBe(dash.usersTotal)
    cleanup()

    renderApp({ path: `/analytics/vehicles?${MONTH}`, service })
    expect(await summaryValue('additions')).toBe(dash.additions)
    expect(await listTotal()).toBe(dash.additions)
    cleanup()

    renderApp({ path: `/analytics/subscriptions?${MONTH}&service=PREMIUM`, service })
    expect(await summaryValue('active')).toBe(dash.premiumActive)
    cleanup()

    // Abunəliklər shows the base state + new/deleted per service tab (no "Hamısı"; default Avtomobillər).
    const all = (await service.getSubscriptionSummary({ dataset: 'demo', from: '2026-11-01', to: '2026-11-30' })).data
    expect(all.activated).toBe(dash.activated)
    expect(all.deactivated).toBe(dash.deactivated)
    // Aktivləşən / Deaktiv olan cards → Abunəlik hadisələri: the list count = the card
    renderApp({ path: `/analytics/events?${MONTH}&eventGroup=activation`, service })
    expect(await listTotal()).toBe(dash.activated)
    cleanup()
    renderApp({ path: `/analytics/events?${MONTH}&eventGroup=deactivation`, service })
    expect(await listTotal()).toBe(dash.deactivated)
    cleanup()

    const subs = (await service.getSubscriptionSummary({ dataset: 'demo', from: '2026-11-01', to: '2026-11-30', service: 'VEHICLES' })).data
    renderApp({ path: `/analytics/subscriptions?${MONTH}`, service })
    for (const key of ['total', 'active', 'noBalance', 'created', 'deletions']) {
      expect(await summaryValue(key)).toBe(subs[key])
    }
    // Avtomobillər (user, 12.12.2026): Silinən card = every deleted vehicle; Ümumi = Aktiv + Balans yoxdur
    expect(await summaryValue('deleted')).toBe(subs.deleted)
    expect(subs.deleted).toBeGreaterThan(0)
    expect(subs.total).toBe(subs.active + subs.noBalance)
  }, 30_000)
})
