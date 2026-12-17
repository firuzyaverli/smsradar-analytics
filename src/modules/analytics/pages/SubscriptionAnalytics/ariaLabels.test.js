import { waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/renderApp'

/** User, 13.12.2026: a screen reader must tell the list buttons apart (status + count in the name). */
describe('Abunəlik analitikası — button names', () => {
  it('every "siyahını aç" button has its own name; the status parts name their status', async () => {
    renderApp({ path: '/analytics/subscription-analytics?service=PREMIUM' })
    await waitFor(() => expect(document.querySelectorAll('main button[aria-label$="siyahını aç"]').length).toBeGreaterThan(3), { timeout: 20_000 })
    const names = [...document.querySelectorAll('main button[aria-label$="siyahını aç"]')].map((b) => b.getAttribute('aria-label'))
    expect(new Set(names).size).toBe(names.length)
    for (const status of ['Aktiv', 'Balans yoxdur', 'Deaktiv edib']) {
      expect(names.some((n) => n.startsWith(`Premium-a qoşulanlar — ${status}: `)), status).toBe(true)
    }
    expect(document.title).toBe('Abunəlik analitikası · SMSRadar Analytics')
  }, 30_000)
})
