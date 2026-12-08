import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createTestService, renderApp, TEST_NOW } from '@/test/renderApp'
import { PERMISSIONS } from '../../registry/enums'
import { LIFECYCLE_CARDS } from '../../registry/lifecycleMetrics'
import { formatNumber } from '../../utils/format'
import { LIFECYCLE_UNAVAILABLE_MESSAGE } from '.'

const PATH = '/analytics/subscription-analytics'
const AS_OF = '2026-12-03'
const without = (...removed) => PERMISSIONS.filter((p) => !removed.includes(p))
const search = (router) => router.state.location.search
/** Text matchers collapse the non-breaking thousands separator to a space. */
const shown = (n) => formatNumber(n).replace(/\u00A0/g, ' ')

const card = (id) => {
  const el = document.querySelector(`[data-card="${id}"]`)
  if (!el) throw new Error(`card ${id} not rendered`)
  return el
}
const chart = (id) => {
  const el = document.querySelector(`[data-chart="lifecycle-${id}"]`)
  if (!el) throw new Error(`chart ${id} not rendered`)
  return el
}
const cardValue = (id) => card(id).querySelector('[data-value]').getAttribute('data-value')

const ready = async () => {
  await screen.findByRole('heading', { name: 'Abunəlik analitikası', level: 1 })
  await waitFor(() => expect(document.querySelectorAll('[data-card]')).toHaveLength(7))
  await waitFor(() => expect(document.querySelectorAll('[data-chart^="lifecycle-"]')).toHaveLength(2))
  await waitFor(() => expect(document.querySelectorAll('[data-chart][data-state="LOADING"]')).toHaveLength(0))
}

describe('Abunəlik analitikası page', () => {
  it('has its own sidebar item and route; says it uses the same base as every panel; the total card, 6 cards and 2 charts', async () => {
    const service = createTestService()
    renderApp({ path: PATH, service })
    await ready()
    expect(screen.getAllByRole('link', { current: 'page' }).every((a) => a.getAttribute('href')?.startsWith(PATH))).toBe(true)
    expect(screen.getByText(/Bütün panellərlə eyni istifadəçi bazası/)).toBeInTheDocument()
    expect(screen.queryByText('Fərqli demo baza')).not.toBeInTheDocument()
    expect(document.querySelectorAll('[data-chart][data-state="SUCCESS"]')).toHaveLength(2)
    await waitFor(() => expect(screen.getAllByTestId('apex-chart')).toHaveLength(2))
    expect(screen.getByRole('tab', { name: 'Premium', selected: true })).toBeInTheDocument()

    const summary = await service.getLifecycleSummary({ dataset: 'demo', service: 'PREMIUM', asOf: AS_OF, population: 'ALL' })
    for (const c of LIFECYCLE_CARDS) expect(cardValue(c.id), c.id).toBe(String(summary.data.cards[c.id].value))
  })

  it('cards and charts agree: "Ay sonu aktiv" of the main chart table (last month) = card 1', async () => {
    renderApp({ path: PATH })
    await ready()
    fireEvent.click(within(chart('monthlyFlow')).getByRole('button', { name: /cədvəl görünüşü/ }))
    const table = within(chart('monthlyFlow')).getByRole('table')
    const headers = within(table).getAllByRole('columnheader').map((h) => h.textContent)
    const lastRow = within(table).getAllByRole('row').at(-1)
    expect(within(lastRow).getByRole('rowheader').textContent).toBe('Dekabr 2026')
    expect(lastRow.querySelectorAll('td')[headers.indexOf('Ay sonu aktiv') - 1].textContent).toBe(formatNumber(Number(cardValue('active'))))
  })

  it('service tab and as-of date are URL state; no population filter (an old population link covers all users)', async () => {
    const { router } = renderApp({ path: `${PATH}?service=EXAM&asOf=2025-06-30&population=EVER_PAID` })
    await ready()
    expect(screen.getByRole('tab', { name: 'İmtahan', selected: true })).toBeInTheDocument()
    expect(screen.getByLabelText('Vəziyyət tarixi')).toHaveValue('30.06.2025')
    expect(screen.queryByLabelText('Populyasiya')).toBeNull()
    expect(screen.queryByRole('option', { name: 'Ən azı bir dəfə ödəniş edənlər' })).toBeNull()
    await waitFor(() => expect(search(router)).toBe('?service=EXAM&asOf=2025-06-30'))
    expect(cardValue('neverSubscribed')).not.toBe('not-applicable')

    fireEvent.click(screen.getByRole('tab', { name: 'Premium' }))
    await waitFor(() => expect(search(router)).toBe('?asOf=2025-06-30'))
  })

  it('Avtomobillər / Vəsiqələr tabs count subscriptions; "Hazırda aktiv" = the panel\'s active subscriptions', async () => {
    const service = createTestService()
    const { router } = renderApp({ path: PATH, service })
    await ready()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Premium', 'İmtahan', 'Avtomobillər', 'Vəsiqələr', 'Avto hesabat'])
    for (const [name, id] of [['Avtomobillər', 'VEHICLES'], ['Vəsiqələr', 'LICENSES']]) {
      fireEvent.click(screen.getByRole('tab', { name }))
      await waitFor(() => expect(search(router)).toBe(`?service=${id}`))
      await screen.findByText('Ümumi abunəliklər')
      await waitFor(() => expect(document.querySelectorAll('[data-chart][data-state="LOADING"]')).toHaveLength(0))
      expect(screen.getByText(/Hər abunəlik ayrıca sayılır/)).toBeInTheDocument()
      const summary = await service.getLifecycleSummary({ dataset: 'demo', service: id, asOf: AS_OF, population: 'ALL' })
      await waitFor(() => expect(cardValue('active')).toBe(String(summary.data.cards.active.value)))
    }
  }, 20_000) // two tabs over the full subscription base

  it('Avto hesabat tab: one-time reports, not a subscription — attempts (Uğurlu / Uğursuz, 3 / 6 AZN), users, months and days; every number opens its list', async () => {
    const service = createTestService()
    const { router } = renderApp({ path: PATH, service })
    await ready()
    fireEvent.click(screen.getByRole('tab', { name: 'Avto hesabat' }))
    await waitFor(() => expect(search(router)).toBe('?service=AUTO_REPORT'))
    await screen.findByText(/Abunəlik deyil, birdəfəlik ödənişdir/)
    await waitFor(() => expect(document.querySelectorAll('[data-chart^="lifecycle-autoReport-"]')).toHaveLength(2))
    await waitFor(() => expect(document.querySelectorAll('[data-chart][data-state="LOADING"]')).toHaveLength(0))
    // no lifecycle wording on this tab
    expect(screen.queryByText('Hazırda aktiv istifadəçilər')).toBeNull()

    const { cards } = (await service.getAutoReportSummary({ dataset: 'demo', asOf: AS_OF })).data
    expect(cardValue('total')).toBe(String(cards.total))
    const part = (id) => document.querySelector(`[data-total-part="${id}"] [data-value]`).getAttribute('data-value')
    expect([part('success'), part('failed'), part('successAzn3'), part('successAzn6')]).toEqual([cards.success, cards.failed, cards.successAzn3, cards.successAzn6].map(String))
    for (const id of ['buyers', 'repeatBuyers', 'failedOnly']) expect(cardValue(id)).toBe(String(cards[id]))
    expect(chart('autoReport-monthly').textContent).toContain('Aylar üzrə ödəniş cəhdləri')
    expect(chart('autoReport-daily').textContent).toContain('Günlər üzrə ödəniş cəhdləri')

    // Uğurlu → the sold reports' list (payment attempts)
    fireEvent.click(within(document.querySelector('[data-total-part="success"]')).getByRole('button', { name: /^Uğurlu: .* siyahını aç$/ }))
    const drawer = await screen.findByRole('dialog', { name: 'Uğurlu' })
    await waitFor(() => expect(within(drawer).getByTestId('drill-total')).toHaveTextContent(shown(cards.success)))
    const headers = within(drawer).getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(expect.arrayContaining(['Tranzaksiya ID', 'Tarix', 'User ID', 'Mobil', 'Paket', 'Avtomobil', 'Status', 'Səbəb']))
    fireEvent.click(within(drawer).getByRole('button', { name: 'Bağla' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // the day chart's month picker
    fireEvent.change(screen.getByLabelText('Ay'), { target: { value: '2026-11' } })
    await waitFor(() => expect(chart('autoReport-daily').textContent).toContain('Noyabr 2026'))
  }, 20_000)

  it('service tab switch: one loader until every load of the tab is done, then the new tab\'s data at once', async () => {
    const service = createTestService()
    renderApp({ path: PATH, service })
    await ready()
    const gated = () => document.querySelectorAll('[data-loading-gate="loading"]').length
    const busy = () => document.querySelectorAll('main [aria-busy="true"], main [data-state="LOADING"]').length
    await waitFor(() => expect(gated()).toBe(0))

    fireEvent.click(screen.getByRole('tab', { name: 'İmtahan' }))
    expect(gated()).toBe(1)
    expect(screen.getByText('Səhifə yüklənir…')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'İmtahan', selected: true })).toBeInTheDocument() // tabs stay visible

    await waitFor(() => expect(gated()).toBe(0))
    expect(busy()).toBe(0)
    const summary = await service.getLifecycleSummary({ dataset: 'demo', service: 'EXAM', asOf: AS_OF, population: 'ALL' })
    expect(cardValue('active')).toBe(String(summary.data.cards.active.value))
  })

  it('drops invalid URL params (as-of outside the history, unknown service / population / mode)', async () => {
    const { router } = renderApp({ path: `${PATH}?asOf=2026-12-04&service=TAXI&population=X&tenureMode=foo&dataset=lifecycleDemo` })
    await ready()
    await waitFor(() => expect(search(router)).toBe(''))
    expect(screen.getByLabelText('Vəziyyət tarixi')).toHaveValue('03.12.2026')
  })

  it('every chart is month by month: 12 months, month names only (no dates) in the period line and table', async () => {
    renderApp({ path: PATH })
    await ready()
    for (const id of ['monthlyFlow', 'frequencyFlow']) {
      expect(chart(id).querySelector('header p').textContent, id).toMatch(/· Yanvar 2026 – Dekabr 2026$/)
    }
    fireEvent.click(within(chart('monthlyFlow')).getByRole('button', { name: /cədvəl görünüşü/ }))
    const rows = within(within(chart('monthlyFlow')).getByRole('table')).getAllByRole('rowheader').map((r) => r.textContent)
    const names = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'İyun', 'İyul', 'Avqust', 'Sentyabr', 'Oktyabr', 'Noyabr', 'Dekabr']
    expect(rows).toEqual(names.map((m) => `${m} 2026`))
  })

  it('imported dataset: the page explains that lifecycle history is required (no demo fallback)', async () => {
    renderApp({ path: `${PATH}?dataset=imported` })
    expect(await screen.findByText(LIFECYCLE_UNAVAILABLE_MESSAGE)).toBeInTheDocument()
    expect(document.querySelectorAll('[data-card]')).toHaveLength(0)
  })

  it('needs analytics.view only; without it the route is denied', async () => {
    renderApp({ path: PATH, permissions: without('analytics.view_details', 'analytics.export') })
    await ready()
    renderApp({ path: PATH, permissions: without('analytics.view') })
    expect(await screen.findByRole('heading', { name: 'Giriş qadağandır' })).toBeInTheDocument()
  })
})

describe('Ümumi istifadəçilər card', () => {
  const part = (id) => document.querySelector(`[data-total-part="${id}"] [data-value]`).getAttribute('data-value')

  it('shows the total and how it splits (active / former / never sum to the total; no "Naməlum" row)', async () => {
    const service = createTestService()
    renderApp({ path: PATH, service })
    await ready()
    const summary = await service.getLifecycleSummary({ dataset: 'demo', service: 'PREMIUM', asOf: AS_OF, population: 'ALL' })
    expect(cardValue('total')).toBe(String(summary.data.total))
    expect(part('ACTIVE')).toBe(cardValue('active'))
    expect(part('FORMER')).toBe(cardValue('former'))
    expect(part('NEVER_SUBSCRIBED')).toBe(cardValue('neverSubscribed'))
    const sum = ['ACTIVE', 'FORMER', 'NEVER_SUBSCRIBED'].reduce((n, id) => n + Number(part(id)), 0)
    expect(sum).toBe(summary.data.total)
    // the six cards overlap: ever used = active + former; the relation line says so
    expect(Number(cardValue('everUsed'))).toBe(Number(cardValue('active')) + Number(cardValue('former')))
    expect(document.querySelector('[data-relation="everUsed"]').textContent).toMatch(/hazırda aktiv \+ .* əvvəllər istifadə edib/)
    expect(document.querySelector('[data-relation="returningActive"]').textContent).toMatch(/"hazırda aktiv" içindən/)
    expect(document.querySelector('[data-total-part="UNKNOWN"]')).toBeNull()
    expect(within(card('total')).getAllByText(/%$/)).toHaveLength(3)
    expect(screen.queryByRole('option', { name: 'Yalnız pulsuz istifadə edənlər' })).toBeNull()
    expect(document.querySelector('[data-chart="lifecycle-accessType"]')).toBeNull()
  })

  it('total and its parts open lists with the same counts', async () => {
    renderApp({ path: PATH })
    await ready()
    fireEvent.click(within(card('total')).getByRole('button', { name: /^Ümumi istifadəçilər: .* siyahını aç$/ }))
    let dialog = await screen.findByRole('dialog', { name: 'Ümumi istifadəçilər' })
    await waitFor(() => expect(within(dialog).getByTestId('drill-total')).toHaveTextContent(shown(Number(cardValue('total')))))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bağla' }))

    const never = part('NEVER_SUBSCRIBED')
    fireEvent.click(document.querySelector('[data-total-part="NEVER_SUBSCRIBED"] button'))
    dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByTestId('drill-total')).toHaveTextContent(shown(Number(never))))
  })
})

describe('Abunəlik analitikası drill-down', () => {
  it('a card opens the list; its total equals the card value; Info shows the timeline', async () => {
    renderApp({ path: PATH })
    await ready()
    const value = cardValue('returningActive')
    fireEvent.click(within(card('returningActive')).getByRole('button', { name: /siyahını aç/ }))
    const dialog = await screen.findByRole('dialog', { name: 'Qayıdıb yenidən aktiv olanlar' })
    await waitFor(() => expect(within(dialog).getByTestId('drill-total')).toHaveTextContent(shown(Number(value))))
    const firstRow = within(dialog).getAllByRole('row')[1]
    expect(within(firstRow).getAllByRole('cell')[1].textContent).toMatch(/^994\d{9}$/)

    fireEvent.click(within(firstRow).getByRole('button', { name: /abunəlik tarixçəsi/ }))
    const timeline = await screen.findByTestId('user-timeline')
    // A returning user has at least two periods and a pause between them.
    await waitFor(() => expect(timeline.querySelectorAll('[data-period]').length).toBeGreaterThanOrEqual(2))
    expect(timeline.querySelectorAll('[data-pause]').length).toBeGreaterThanOrEqual(1)
    fireEvent.click(screen.getByRole('button', { name: 'Siyahıya qayıt' }))
    expect(await screen.findByTestId('drill-total')).toBeInTheDocument()
  })

  it('a month chip opens the list of that month with the same total', async () => {
    renderApp({ path: PATH })
    await ready()
    const links = screen.getByRole('list', { name: 'Aylıq hərəkət: kateqoriyalar' })
    const button = within(links).getAllByRole('button').find((b) => !b.disabled)
    const count = button.querySelector('.tabular-nums').textContent
    fireEvent.click(button)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Dekabr 2026/)).toBeInTheDocument()
    await waitFor(() => expect(within(dialog).getByTestId('drill-total')).toHaveTextContent(count))
  })

  it('cumulative indicators open their lists too', async () => {
    renderApp({ path: PATH })
    await ready()
    const tile = await waitFor(() => {
      const el = document.querySelector('[data-indicator="LAST_12M"] button')
      if (!el) throw new Error('indicator not ready')
      return el
    })
    const value = document.querySelector('[data-indicator="LAST_12M"] [data-value]').getAttribute('data-value')
    fireEvent.click(tile)
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByTestId('drill-total')).toHaveTextContent(shown(Number(value))))
  })

  it('search by User ID narrows the list; the search never enters the URL', async () => {
    const { router } = renderApp({ path: PATH })
    await ready()
    fireEvent.click(within(card('active')).getByRole('button', { name: /siyahını aç/ }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getAllByRole('row').length).toBeGreaterThan(1))
    const userId = within(within(dialog).getAllByRole('row')[1]).getAllByRole('cell')[0].textContent
    fireEvent.change(within(dialog).getByLabelText('Axtarış (User ID və ya mobil)'), { target: { value: userId } })
    await waitFor(() => expect(within(dialog).getByTestId('drill-total')).toHaveTextContent('1'))
    expect(search(router)).toBe('')
  })

  it('without analytics.view_details there is no drill-down; without analytics.export no export button', async () => {
    renderApp({ path: PATH, permissions: without('analytics.view_details') })
    await ready()
    expect(within(card('active')).queryByRole('button')).toBeNull()
    expect(screen.queryByRole('list', { name: /kateqoriyalar/ })).toBeNull()

    renderApp({ path: PATH, permissions: without('analytics.export') })
    await waitFor(() => expect(document.querySelectorAll('[data-card="active"] button')).toHaveLength(1))
    fireEvent.click(document.querySelector('[data-card="active"] button'))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByTestId('drill-total')
    expect(within(dialog).queryByRole('button', { name: /Excel export/ })).toBeNull()
  })

  it('export button is shown with analytics.export', async () => {
    renderApp({ path: PATH, now: TEST_NOW })
    await ready()
    fireEvent.click(within(card('active')).getByRole('button', { name: /siyahını aç/ }))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByTestId('drill-total')
    expect(within(dialog).getByRole('button', { name: /Excel export/ })).toBeEnabled()
  })
})
