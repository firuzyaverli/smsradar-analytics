import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/renderApp'

/** User, 14.12.2026: one name for a deleted subscription on every page; a one-day range reads as one date. */
describe('deleted subscriptions: one name everywhere', () => {
  it('Abunəlik analitikası → Vəsiqələr: the tree part is "Silinən", not "Deaktiv edib"', async () => {
    renderApp({ path: '/analytics/subscription-analytics?service=LICENSES' })
    await waitFor(() => expect(document.querySelector('[data-total-part]')).not.toBeNull(), { timeout: 20_000 })
    const tree = document.querySelector('[data-card="total"]')
    expect(tree.textContent).toContain('Silinən')
    expect(tree.textContent).not.toContain('Deaktiv edib')
  }, 30_000)

  it('Ümumi statistika: the Sürücülük vəsiqələri filter says "Silinən"', async () => {
    renderApp({ path: '/analytics/users' })
    const select = await screen.findByLabelText('Sürücülük vəsiqələri')
    const texts = [...select.querySelectorAll('option')].map((o) => o.textContent)
    expect(texts).toContain('Silinən')
    expect(texts).not.toContain('Deaktiv')
  }, 30_000)
})

describe('a one-day range is one date', () => {
  it('Charge analitikası: "30.11.2026 ·", never "30.11.2026 – 30.11.2026"', async () => {
    renderApp({ path: '/analytics/charge-analytics?from=2026-11-30&to=2026-11-30' })
    await waitFor(() => expect(document.querySelector('[data-card="BANK_CARD"]')).not.toBeNull())
    const text = document.querySelector('main').textContent
    expect(text).toContain('30.11.2026 ·')
    expect(text).not.toContain('30.11.2026 – 30.11.2026')
  }, 30_000)
})
