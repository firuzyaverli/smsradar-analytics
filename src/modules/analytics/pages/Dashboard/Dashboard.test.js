import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createTestService, renderApp } from '@/test/renderApp'
import { MESSAGES } from '../../registry/labels'
import { NOTE_NOT_IN_DATASET } from './cards'

const chart = (id) => {
  const el = document.querySelector(`[data-chart="${id}"]`)
  if (!el) throw new Error(`chart ${id} not rendered`)
  return el
}
const card = (id) => {
  const el = document.querySelector(`[data-card="${id}"]`)
  if (!el) throw new Error(`card ${id} not rendered`)
  return el
}
const ready = async () => {
  await screen.findByRole('heading', { name: 'Ümumi panel' })
  await waitFor(() => expect(document.querySelectorAll('[data-card]')).toHaveLength(13))
  await waitFor(() => expect(document.querySelectorAll('[data-chart][data-state="LOADING"]')).toHaveLength(0))
}

describe('Dashboard (DEMO)', () => {
  it('renders 13 cards and 12 charts with data', async () => {
    renderApp()
    await ready()
    expect(document.querySelectorAll('[data-chart]')).toHaveLength(12)
    expect(document.querySelectorAll('[data-chart][data-state="SUCCESS"]')).toHaveLength(12)
    await waitFor(() => expect(screen.getAllByTestId('apex-chart')).toHaveLength(12))
    expect(within(card('premium')).getByText('03.12.2026 vəziyyəti')).toBeInTheDocument()
    expect(within(card('new_users')).getByText('01.06.2026 – 03.12.2026')).toBeInTheDocument()
  })

  it('subscription charts draw active, inactive and total', async () => {
    renderApp()
    await ready()
    const apex = within(chart('premium')).getByTestId('apex-chart')
    expect(JSON.parse(apex.dataset.series ?? '[]')).toEqual(['Aktiv', 'Deaktiv', 'Hamısı'])
  })

  it('the date filter drives cards and every chart', async () => {
    renderApp({ path: '/analytics/dashboard?from=2026-11-10&to=2026-11-13' }) // "to" exclusive → 10–12.11
    await ready()
    expect(within(card('premium')).getByText('12.11.2026 vəziyyəti')).toBeInTheDocument()
    for (const id of ['vehicles', 'new_users', 'charges', 'subscription_status']) {
      fireEvent.click(within(chart(id)).getByRole('button', { name: /cədvəl görünüşü/ }))
    }
    for (const id of ['vehicles', 'new_users', 'charges']) {
      const rows = within(chart(id)).getAllByRole('row').slice(1)
      expect(rows.map((r) => within(r).getAllByRole('rowheader')[0]?.textContent)).toEqual(['10.11.2026', '11.11.2026', '12.11.2026'])
    }
    expect(within(chart('subscription_status')).getByRole('table')).toHaveAccessibleName(/Premium · 12\.11\.2026 vəziyyəti/)
  })

  it('table view toggles back to the chart', async () => {
    renderApp()
    await ready()
    const btn = within(chart('lottery')).getByRole('button', { name: /cədvəl görünüşü/ })
    fireEvent.click(btn)
    expect(btn).toHaveAttribute('aria-pressed', 'true')
    expect(within(chart('lottery')).getByRole('table')).toBeInTheDocument()
    fireEvent.click(btn)
    expect(within(chart('lottery')).getByTestId('apex-chart')).toBeInTheDocument()
  })

  it('chart 11: Premium by default, service select and status/events toggle', async () => {
    renderApp()
    await ready()
    const c = chart('subscription_status')
    const select = within(c).getByLabelText('Xidmət')
    expect(select).toHaveValue('PREMIUM')
    expect(within(c).getByTestId('apex-chart').dataset.type).toBe('donut')
    fireEvent.change(select, { target: { value: 'EXAM' } })
    await waitFor(() => expect(within(c).getByText(/İmtahan · 03\.12\.2026 vəziyyəti/)).toBeInTheDocument())
    fireEvent.click(within(c).getByRole('button', { name: 'Əməliyyatlar' }))
    expect(within(c).getByRole('button', { name: 'Əməliyyatlar' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(within(c).getByTestId('apex-chart').dataset.type).toBe('bar'))
    expect(JSON.parse(within(c).getByTestId('apex-chart').dataset.series ?? '[]')).toEqual(['Aktivləşmə', 'Deaktivləşmə'])
    expect(within(c).getByText(/İmtahan · 01\.06\.2026 – 03\.12\.2026/)).toBeInTheDocument()
  })

  it('a range partly outside DEMO shows partial charts and no flow total', async () => {
    renderApp({ path: '/analytics/dashboard?from=2026-12-01&to=2026-12-05' }) // → 01–04.12
    await ready()
    expect(screen.getByText(MESSAGES.partialRange)).toBeInTheDocument()
    expect(chart('new_users').dataset.state).toBe('PARTIAL')
    expect(chart('charges').dataset.state).toBe('PARTIAL')
    expect(within(card('new_users')).getByText('—')).toBeInTheDocument()
    // snapshot on 04.12 has no data: no fallback to 03.12
    expect(within(card('lottery')).getByText('04.12.2026 üzrə məlumat yoxdur')).toBeInTheDocument()
  })
})

describe('Dashboard links and permissions', () => {
  it('linked cards keep dataset/from/to; customer cards are not links', async () => {
    renderApp({ path: '/analytics/dashboard?from=2026-11-20&to=2026-11-26' })
    await ready()
    const link = screen.getByRole('link', { name: /^Premium .* — ətraflı bax$/ })
    expect(link).toHaveAttribute('href', '/analytics/subscriptions?from=2026-11-20&to=2026-11-26&service=PREMIUM')
    expect(screen.getByRole('link', { name: /^Yeni istifadəçilər .* — ətraflı bax$/ })).toHaveAttribute(
      'href',
      '/analytics/users?regFrom=2026-11-20&regTo=2026-11-26',
    )
    expect(screen.getByRole('link', { name: /^Qəza tarixçəsi .* — ətraflı bax$/ })).toHaveAttribute('href', '/analytics/users?regTo=2026-11-26')
    for (const id of ['card_customers', 'lottery', 'premium_exam']) {
      expect(card(id).tagName).toBe('ARTICLE')
      expect(card(id)).not.toHaveAttribute('aria-disabled')
    }
    expect(document.querySelectorAll('a[data-card]')).toHaveLength(10)
  })

  it('without analytics.view_details the cards are shown but not clickable', async () => {
    renderApp({ permissions: ['analytics.view'] })
    await ready()
    expect(document.querySelectorAll('a[data-card]')).toHaveLength(0)
    expect(card('premium')).toHaveAttribute('aria-disabled', 'true')
    expect(card('card_customers')).not.toHaveAttribute('aria-disabled')
  })
})

describe('Dashboard (IMPORTED)', () => {
  it('Excel metrics are shown; DEMO-only metrics say "not in dataset"; no DEMO fallback', async () => {
    const service = createTestService()
    await service.importDailyMetrics(
      [
        { date: '2026-11-05', metricKey: 'premium_active', value: 40 },
        { date: '2026-11-05', metricKey: 'premium_total', value: 55 },
        { date: '2026-11-05', metricKey: 'accident_history_total', value: 0 },
      ],
      { policy: 'keep' },
    )
    renderApp({ path: '/analytics/dashboard?dataset=imported&from=2026-11-05&to=2026-11-05', service })
    await ready()
    const premium = card('premium')
    expect(within(premium).getByText('40')).toBeInTheDocument()
    expect(within(premium).getByText('55')).toBeInTheDocument()
    expect(within(premium).getByText(NOTE_NOT_IN_DATASET)).toBeInTheDocument() // inactive ≠ 55 − 40
    expect(within(premium).queryByText('15')).toBeNull()
    expect(within(card('accidents')).getByText('0')).toBeInTheDocument()
    expect(within(card('new_users')).getByText(NOTE_NOT_IN_DATASET)).toBeInTheDocument()

    expect(JSON.parse(within(chart('premium')).getByTestId('apex-chart').dataset.series ?? '[]')).toEqual(['Aktiv', 'Hamısı'])
    expect(within(chart('premium')).getByText('Deaktiv: bu dataset üzrə mövcud deyil')).toBeInTheDocument()
    expect(chart('accidents').dataset.state).toBe('EMPTY')
    for (const id of ['new_users', 'vehicle_additions', 'charges', 'subscription_status']) {
      expect(chart(id).dataset.state).toBe('UNAVAILABLE')
      expect(within(chart(id)).getByText(MESSAGES.metricUnavailableForDataset)).toBeInTheDocument()
    }
    expect(chart('vehicles').dataset.state).toBe('UNAVAILABLE')
    expect(within(chart('vehicles')).getByText(MESSAGES.noDataInRange)).toBeInTheDocument()
  })

  it('empty IMPORTED shows the import prompt instead of the dashboard', async () => {
    renderApp({ path: '/analytics/dashboard?dataset=imported' })
    expect(await screen.findByText(MESSAGES.importedEmpty)).toBeInTheDocument()
    expect(document.querySelectorAll('[data-chart]')).toHaveLength(0)
  })
})
