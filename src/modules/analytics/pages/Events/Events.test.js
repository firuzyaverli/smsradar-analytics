import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderApp } from '@/test/renderApp'
import { statusText } from './'

/** User, 13.12.2026: a vehicle has no Deaktiv / Ləğv edilib — a deactivated vehicle is deleted. */
describe('Abunəlik hadisələri — Avtomobillər', () => {
  it('a vehicle reads Silinən (Deaktiv / Ləğv edilib), Balans yoxdur stays; other services keep their status', () => {
    const vehicle = { service: 'VEHICLES' }
    expect(statusText(vehicle, 'INACTIVE')).toBe('Silinən')
    expect(statusText(vehicle, 'CANCELLED')).toBe('Silinən')
    expect(statusText(vehicle, 'NO_BALANCE')).toBe('Balans yoxdur')
    expect(statusText(vehicle, 'ACTIVE')).toBe('Aktiv')
    expect(statusText({ service: 'PREMIUM' }, 'INACTIVE')).toBe('Deaktiv')
  })

  it('the table: no Deaktiv / Ləğv edilib in a vehicle row; the page explains the Balans yoxdur deletions', async () => {
    renderApp({ path: '/analytics/events?eventGroup=deactivation&service=VEHICLES&from=2026-11-01&to=2026-11-30' })
    const table = await screen.findByRole('table')
    await waitFor(() => expect(within(table).getAllByRole('row').length).toBeGreaterThan(2))
    const text = table.querySelector('tbody').textContent
    expect(text).toContain('Silinən')
    expect(text).not.toContain('Ləğv edilib')
    expect(text).not.toMatch(/Deaktiv(?! edildi)/)
    expect(screen.getByText(/Balans yoxdur statusunda ikən silinən maşın/)).toBeInTheDocument()
    await waitFor(() => expect(document.title).toBe('Abunəlik hadisələri · SMSRadar Analytics'))
  }, 30_000)
})

describe('one name for a deleted subscription (user, 14.12.2026)', () => {
  it('Vəsiqələr = Avtomobillər "Silinən"; Premium / İmtahan "Deaktiv" (Ləğv edilib too)', () => {
    for (const status of ['INACTIVE', 'CANCELLED']) {
      expect(statusText({ service: 'LICENSES' }, status)).toBe('Silinən')
      expect(statusText({ service: 'VEHICLES' }, status)).toBe('Silinən')
      expect(statusText({ service: 'PREMIUM' }, status)).toBe('Deaktiv')
      expect(statusText({ service: 'EXAM' }, status)).toBe('Deaktiv')
    }
    expect(statusText({ service: 'LICENSES' }, 'NO_BALANCE')).toBe('Balans yoxdur')
  })
})

describe('Kim column (BUG-12, 17.12.2026)', () => {
  it('a change made by the payment system is "Sistem"; "Balans bitdi" is only the event', async () => {
    renderApp({ path: '/analytics/events?eventGroup=deactivation&initiatedBy=SYSTEM&from=2026-11-01&to=2026-11-30' })
    const table = await screen.findByRole('table')
    await waitFor(() => expect(within(table).getAllByRole('row').length).toBeGreaterThan(2))
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent)
    const row = within(within(table).getAllByRole('row')[1]).getAllByRole('cell')
    expect(row[headers.indexOf('Kim')]).toHaveTextContent(/^Sistem$/)
  }, 30_000)
})
