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
/** Row headers of a chart's table view (opened here). */
const tableRows = (id) => {
  fireEvent.click(within(chart(id)).getByRole('button', { name: /cədvəl görünüşü/ }))
  return within(chart(id))
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('rowheader')[0]?.textContent)
}
const MONTHS_2026 = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun', 'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr'].map((m) => `${m} 2026`)

const ready = async () => {
  await screen.findByRole('heading', { name: 'Ümumi panel' })
  await waitFor(() => expect(document.querySelectorAll('[data-card]')).toHaveLength(13))
  await waitFor(() => expect(document.querySelectorAll('[data-chart][data-state="LOADING"]')).toHaveLength(0))
}

describe('Dashboard (DEMO)', () => {
  it('renders 13 cards and 13 charts with data (one per card + statuses; Premium + İmtahan and Charge əməliyyatları hidden)', async () => {
    renderApp()
    await ready()
    expect(document.querySelectorAll('[data-chart]')).toHaveLength(13)
    expect(document.querySelectorAll('[data-chart][data-state="SUCCESS"]')).toHaveLength(13)
    await waitFor(() => expect(screen.getAllByTestId('apex-chart')).toHaveLength(13))
    expect(document.querySelector('[data-chart="charges"]')).toBeNull()
    expect(document.querySelector('[data-chart="premium_exam"]')).toBeNull()
    expect(within(card('premium')).getByText('03.12.2026 vəziyyəti')).toBeInTheDocument()
    expect(within(card('new_users')).getByText('01.01.2026 – 03.12.2026')).toBeInTheDocument()
  })

  it('every card has its chart, month by month over the last 12 months', async () => {
    renderApp()
    await ready()
    const apex = within(chart('premium')).getByTestId('apex-chart')
    // The card's numbers on each month's last day (snapshot cards) / in each month (interval cards).
    expect(JSON.parse(apex.dataset.series ?? '[]')).toEqual(['Aktiv abunəliklər', 'Deaktiv abunəliklər'])
    expect(within(chart('premium')).getByText('Hər ayın sonuna: aktiv və deaktiv abunəliklər · Yanvar 2026 – Dekabr 2026')).toBeInTheDocument()
    expect(JSON.parse(within(chart('lottery')).getByTestId('apex-chart').dataset.series ?? '[]')).toEqual(['Loto şansları'])
    expect(JSON.parse(within(chart('auto_report')).getByTestId('apex-chart').dataset.series ?? '[]')).toEqual(['Uğurlu', 'Uğursuz'])
    for (const c of document.querySelectorAll('[data-card]')) if (c.dataset.card !== 'premium_exam') expect(chart(c.dataset.card), c.dataset.card).toBeTruthy()
    for (const id of ['vehicles', 'card_customers', 'lottery', 'auto_report', 'users_total', 'new_users', 'vehicle_additions', 'activated', 'deactivated']) {
      expect(tableRows(id), id).toEqual(MONTHS_2026)
    }
  })

  it('the date filter drives cards and every chart', async () => {
    renderApp({ path: '/analytics/dashboard?from=2026-11-10&to=2026-11-13' }) // "to" exclusive → 10–12.11
    await ready()
    expect(within(card('premium')).getByText('12.11.2026 vəziyyəti')).toBeInTheDocument()
    // Month charts: the 12 months up to the range's last day (from the data's first month), not its days.
    for (const id of ['vehicles', 'new_users']) expect(tableRows(id)).toEqual(MONTHS_2026.slice(0, 11))
    fireEvent.click(within(chart('subscription_status')).getByRole('button', { name: /cədvəl görünüşü/ }))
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
    expect(JSON.parse(within(c).getByTestId('apex-chart').dataset.series ?? '[]')).toEqual(['Yeni', 'Qayıdan', 'Silinib', 'Balans yoxdur'])
    expect(within(c).getByText(/İmtahan · Hər ay: .* · Yanvar 2026 – Dekabr 2026/)).toBeInTheDocument()
  })

  it('a range partly outside DEMO shows partial charts (months up to the last day with data) and no flow total', async () => {
    renderApp({ path: '/analytics/dashboard?from=2026-12-01&to=2026-12-05' }) // → 01–04.12
    await ready()
    expect(screen.getByText(MESSAGES.partialRange)).toBeInTheDocument()
    for (const id of ['new_users', 'auto_report']) expect(chart(id).dataset.state, id).toBe('PARTIAL')
    expect(tableRows('new_users')).toEqual(MONTHS_2026)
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
    // Avto hesabat → its Abunəlik analitikası tab at the interval's last day (25.11; "to" is exclusive).
    expect(screen.getByRole('link', { name: /^Avto hesabat .* — ətraflı bax$/ })).toHaveAttribute('href', '/analytics/subscription-analytics?service=AUTO_REPORT&asOf=2026-11-25')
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
        { date: '2026-11-05', metricKey: 'card_customers_total', value: 0 },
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
    expect(within(card('card_customers')).getByText('0')).toBeInTheDocument()
    expect(within(card('auto_report')).getAllByText(NOTE_NOT_IN_DATASET).length).toBeGreaterThan(0)
    expect(within(card('new_users')).getByText(NOTE_NOT_IN_DATASET)).toBeInTheDocument()

    // The charts read the same Excel metrics as the cards; DEMO-only metrics / events stay unavailable.
    expect(chart('premium').dataset.state).toBe('SUCCESS')
    expect(chart('card_customers').dataset.state).toBe('EMPTY')
    for (const id of ['vehicles', 'auto_report', 'new_users', 'vehicle_additions', 'subscription_status']) {
      expect(chart(id).dataset.state, id).toBe('UNAVAILABLE')
      expect(within(chart(id)).getByText(MESSAGES.metricUnavailableForDataset)).toBeInTheDocument()
    }
  })

  it('empty IMPORTED shows the import prompt instead of the dashboard', async () => {
    renderApp({ path: '/analytics/dashboard?dataset=imported' })
    expect(await screen.findByText(MESSAGES.importedEmpty)).toBeInTheDocument()
    expect(document.querySelectorAll('[data-chart]')).toHaveLength(0)
  })
})
