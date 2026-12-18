import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createTestService, renderApp, TEST_NOW } from '@/test/renderApp'
import { PERMISSIONS } from '../../registry/enums'
import { HISTORY_PARTS } from '../../registry/lifecycleMetrics'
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

// Premium has 3 month charts (+ Qeydiyyatdan bəri keçən müddət) and 8 [data-card] (status tree + Aktiv, history tree + its 5 parts), the other tabs 2 and 8.
const ready = async (charts = 3) => {
  await screen.findByRole('heading', { name: 'Abunəlik analitikası', level: 1 })
  await waitFor(() => expect(document.querySelectorAll('[data-card]')).toHaveLength(8))
  await waitFor(() => expect(document.querySelectorAll('[data-chart^="lifecycle-"]')).toHaveLength(charts))
  await waitFor(() => expect(document.querySelectorAll('[data-chart][data-state="LOADING"]')).toHaveLength(0))
}

describe('Abunəlik analitikası page', () => {
  it('has its own sidebar item and route; says it uses the same base as every panel; the status tree and the history tree and 3 charts (Premium)', async () => {
    const service = createTestService()
    renderApp({ path: PATH, service })
    await ready()
    expect(screen.getAllByRole('link', { current: 'page' }).every((a) => a.getAttribute('href')?.startsWith(PATH))).toBe(true)
    expect(screen.getByText(/Bütün panellərlə eyni istifadəçi bazası/)).toBeInTheDocument()
    expect(screen.queryByText('Fərqli demo baza')).not.toBeInTheDocument()
    expect(document.querySelectorAll('[data-chart][data-state="SUCCESS"]')).toHaveLength(3)
    await waitFor(() => expect(screen.getAllByTestId('apex-chart')).toHaveLength(3))
    expect(screen.getByRole('tab', { name: 'Premium', selected: true })).toBeInTheDocument()

    const summary = await service.getLifecycleSummary({ dataset: 'demo', service: 'PREMIUM', asOf: AS_OF, population: 'ALL' })
    for (const id of ['active', ...HISTORY_PARTS.map((x) => x.id)]) expect(cardValue(id), id).toBe(String(summary.data.cards[id].value))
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

  it('Premium only: Aktiv + Balans yoxdur at each month end by time since registration; the last month = the Ümumi panel', async () => {
    const service = createTestService()
    renderApp({ path: PATH, service })
    await ready()
    const c = chart('registrationTenureFlow')
    expect(c.querySelector('header p').textContent).toMatch(/^Hər ayın sonunda abunəliyi Aktiv və ya Balans yoxdur olanlar .* · Yanvar 2026 – Dekabr 2026$/)
    expect(JSON.parse(within(c).getByTestId('apex-chart').dataset.series ?? '[]')).toEqual(['1 aydan az', '1–3 ay', '3–6 ay', '6–12 ay', '1 il və daha çox'])
    fireEvent.click(within(c).getByRole('button', { name: /cədvəl görünüşü/ }))
    const lastRow = within(within(c).getByRole('table')).getAllByRole('row').at(-1)
    const headers = within(within(c).getByRole('table')).getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers.slice(1, 3)).toEqual(['Ay sonu Aktiv + Balans yoxdur', 'Ay sonu Aktiv + Balans yoxdur: 1 aydan az'])
    const [total, ...parts] = [...lastRow.querySelectorAll('td')].map((td) => Number(td.textContent.replace(/\D/g, '')))
    expect(parts.reduce((a, b) => a + b, 0)).toBe(total)
    // The last month = the Ümumi panel's Premium Aktiv + Balans yoxdur on the as-of day (more than the active users alone).
    const metrics = (await service.getDailyMetrics({ dataset: 'demo', from: AS_OF, to: AS_OF, metricKeys: ['premium_active', 'premium_no_balance'] })).data
    expect(total).toBe(metrics.reduce((n, m) => n + m.value, 0))
    expect(total).toBeGreaterThan(Number(cardValue('active')))
    // The total card shows Aktiv + Balans yoxdur (= the panels) under the subscribed parts, once.
    expect(Number(document.querySelector('[data-open="active"] [data-value]').dataset.value)).toBe(total)
    expect(document.querySelectorAll('[data-open]')).toHaveLength(1)
    // Premium / İmtahan have Deaktiv, not Silinən (18.12.2026: only Vəsiqələr reads "Silinəni")
    expect(document.querySelector('[data-open="active"]').textContent).toContain('Ümumi rəqəmi Deaktivi də sayır')

    // Cards (as-of date): per tenure group Aktiv and Aktiv + Balans yoxdur; they sum to the card / the chart's last month.
    const cards = await screen.findByRole('region', { name: /^Qeydiyyatdan bəri keçən müddət: .* vəziyyəti$/ })
    const groups = cards.querySelectorAll('[data-tenure]')
    expect([...groups].map((g) => g.dataset.tenure)).toEqual(['D0_30', 'D30_90', 'D90_180', 'D180_365', 'D365_PLUS'])
    const valueOf = (g, view) => Number(g.querySelector(`[data-view="${view}"] [data-value]`).dataset.value)
    expect([...groups].map((g) => valueOf(g, 'OPEN'))).toEqual(parts)
    expect([...groups].reduce((n, g) => n + valueOf(g, 'ACTIVE'), 0)).toBe(Number(cardValue('active')))
    for (const g of groups) expect(valueOf(g, 'ACTIVE')).toBeLessThanOrEqual(valueOf(g, 'OPEN'))

    // Toggle: Aktiv → the chart's last month = card 1.
    fireEvent.click(within(c).getByRole('button', { name: 'Aktiv' }))
    expect(within(c).getByRole('button', { name: 'Aktiv' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(c.querySelector('header p').textContent).toMatch(/^Hər ayın sonunda aktiv olanlar/))
    const activeRow = within(within(c).getByRole('table')).getAllByRole('row').at(-1)
    expect(Number(activeRow.querySelector('td').textContent.replace(/\D/g, ''))).toBe(Number(cardValue('active')))

    fireEvent.click(screen.getByRole('tab', { name: 'İmtahan' }))
    await ready(2)
    expect(document.querySelector('[data-chart="lifecycle-registrationTenureFlow"]')).toBeNull()
    expect(screen.queryByRole('region', { name: /^Qeydiyyatdan bəri keçən müddət: / })).toBeNull()
    // İmtahan has the same two trees (one count everywhere); never charged = Balans yoxdur, not its own row.
    expect(document.querySelectorAll('[data-open]')).toHaveLength(1)
    expect(document.querySelector('[data-open="active"]').textContent).toContain('Ümumi rəqəmi Deaktivi də sayır')
    expect(document.querySelector('[data-total-part="subscribed"]')).not.toBeNull()
    expect(document.querySelector('[data-total-part="NEVER_PAID"]')).toBeNull()
  })

  it('Premium: "Premium-a qoşulanlar" = Aktiv + Balans yoxdur + Deaktiv edib; each part opens its list', async () => {
    const service = createTestService()
    renderApp({ path: PATH, service })
    await ready()
    const { subscribed, segments } = (await service.getLifecycleSummary({ dataset: 'demo', service: 'PREMIUM', asOf: AS_OF, population: 'ALL' })).data
    const c = card('total')
    const group = c.querySelector('[data-total-part="subscribed"]')
    expect(group.querySelector('[data-value]').dataset.value).toBe(String(subscribed.total))
    expect(subscribed.total).toBe(segments.ACTIVE + segments.FORMER + segments.NEVER_PAID)
    // Ümumi = Heç vaxt qoşulmayıb + Premium-a qoşulub; the old history split (Əvvəllər / pulu çıxmayıb) is not in the total card.
    const never = Number(c.querySelector('[data-total-part="NEVER_SUBSCRIBED"] [data-value]').dataset.value)
    expect(never + subscribed.total).toBe(Number(cardValue('total')))
    expect(c.querySelector('[data-total-part="FORMER"]')).toBeNull()
    expect(c.querySelector('[data-total-part="NEVER_PAID"]')).toBeNull()
    const parts = [...group.querySelectorAll('[data-subscribed-part]')].map((li) => [li.dataset.subscribedPart, Number(li.querySelector('[data-value]').dataset.value)])
    expect(parts.map(([id]) => id)).toEqual(['active', 'noBalance', 'deactivated'])
    expect(parts.reduce((n, [, v]) => n + v, 0)).toBe(subscribed.total)
    expect(parts[0][1]).toBe(Number(cardValue('active')))
    for (const [, v] of parts) expect(v).toBeGreaterThan(0)
    // History tree: the same subscribed users = its five parts (no overlap); first two = Aktiv, last three = Balans yoxdur + Deaktiv.
    expect(cardValue('history')).toBe(String(subscribed.total))
    const hist = [...card('history').querySelectorAll('[data-total-part]')].map((li) => li.dataset.totalPart)
    expect(hist).toEqual(['activeFirst', 'returningActive', 'onceInactive', 'multiInactive', 'neverActive'])
    expect(hist.reduce((n, id) => n + Number(cardValue(id)), 0)).toBe(subscribed.total)
    expect(Number(cardValue('activeFirst')) + Number(cardValue('returningActive'))).toBe(parts[0][1])
    expect(Number(cardValue('onceInactive')) + Number(cardValue('multiInactive')) + Number(cardValue('neverActive'))).toBe(parts[1][1] + parts[2][1])
    expect(Number(cardValue('neverActive'))).toBeGreaterThan(0)
    for (const id of ['former', 'neverSubscribed', 'subscribed', 'neverPaid', 'everUsed']) expect(document.querySelector(`[data-card="${id}"]`)).toBeNull()
    expect(document.querySelector('[data-relation]')).toBeNull()

    fireEvent.click(within(group).getByRole('button', { name: /^Premium-a qoşulanlar — Deaktiv edib: .* — siyahını aç$/ }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByTestId('drill-total')).toHaveTextContent(shown(parts[2][1])))
    expect(within(dialog).getAllByText('Premium-a qoşulanlar — Deaktiv edib').length).toBeGreaterThan(0)
  })

  it('a tenure card number opens its list with the same total', async () => {
    renderApp({ path: PATH })
    await ready()
    const group = (await screen.findByRole('region', { name: /^Qeydiyyatdan bəri keçən müddət: .* vəziyyəti$/ })).querySelector('[data-tenure="D365_PLUS"]')
    const count = group.querySelector('[data-view="ACTIVE"] [data-value]').dataset.value
    fireEvent.click(within(group).getByRole('button', { name: /^1 il və daha çox — Aktiv: .* — siyahını aç$/ }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() => expect(within(dialog).getByTestId('drill-total')).toHaveTextContent(shown(Number(count))))
  })

  it('service tab and as-of date are URL state; no population filter (an old population link covers all users)', async () => {
    const { router } = renderApp({ path: `${PATH}?service=EXAM&asOf=2025-06-30&population=EVER_PAID` })
    await ready(2)
    expect(screen.getByRole('tab', { name: 'İmtahan', selected: true })).toBeInTheDocument()
    expect(screen.getByLabelText('Vəziyyət tarixi')).toHaveValue('30.06.2025')
    expect(screen.queryByLabelText('Populyasiya')).toBeNull()
    expect(screen.queryByRole('option', { name: 'Ən azı bir dəfə ödəniş edənlər' })).toBeNull()
    await waitFor(() => expect(search(router)).toBe('?service=EXAM&asOf=2025-06-30'))
    expect(document.querySelector('[data-total-part="NEVER_SUBSCRIBED"] [data-value]')).not.toBeNull()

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
      // like Premium: Ümumi istifadəçilər → without / with a subscription → their subscriptions (= the panel)
      const { users, subscribed } = summary.data
      const value = (sel) => Number(document.querySelector(sel).getAttribute('data-value'))
      expect(cardValue('total'), id).toBe(String(users.total))
      expect(value('[data-total-part="NEVER_SUBSCRIBED"] [data-value]') + value('[data-total-part="subscribed"] [data-value]'), id).toBe(users.total)
      expect(Number(document.querySelector('[data-parts-total]').getAttribute('data-parts-total')), id).toBe(subscribed.total)
      const parts = [...document.querySelectorAll('[data-subscribed-part] [data-value]')].reduce((n, el) => n + Number(el.getAttribute('data-value')), 0)
      expect(parts, id).toBe(subscribed.total)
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
    const part = (id) => document.querySelector(`[data-total-part="${id}"] [data-value]`).getAttribute('data-value')
    // no payment-attempts card (user, 10.12.2026): only people here; attempts are in the charts
    expect(document.querySelector('[data-card="total"]')).toBeNull()
    for (const id of ['users', 'tried', 'buyers', 'repeatBuyers', 'failedOnly']) expect(cardValue(id)).toBe(String(cards[id]))
    // like Premium: Ümumi istifadəçilər (= the panel) = never tried + tried; tried = bought + never bought
    const users = (await service.getDailyMetrics({ dataset: 'demo', from: AS_OF, to: AS_OF })).data.find((m) => m.metricKey === 'users_total').value
    expect(cards.users).toBe(users)
    expect(Number(part('neverTried')) + Number(part('tried'))).toBe(users)
    expect(cards.buyers + cards.failedOnly).toBe(cards.tried)
    // the package card = the same people who tried; bought / could not buy, each by package
    expect(cardValue('triedByPackage')).toBe(String(cards.tried))
    const sum = (ids) => ids.reduce((n, id) => n + Number(cardValue(id)), 0)
    expect(sum(['buyersAzn3Only', 'buyersAzn6Only', 'buyersBoth'])).toBe(cards.buyers)
    expect(sum(['failedAzn3Only', 'failedAzn6Only', 'failedBoth'])).toBe(cards.failedOnly)
    expect(chart('autoReport-monthly').textContent).toContain('Aylar üzrə ödəniş cəhdləri')
    expect(chart('autoReport-daily').textContent).toContain('Günlər üzrə ödəniş cəhdləri')

    // Yalnız 3 AZN → those users' list
    fireEvent.click(within(document.querySelector('[data-card="buyersAzn3Only"]')).getByRole('button', { name: /^Hesabat alanlar — Yalnız 3 AZN: .* siyahını aç$/ }))
    const drawer = await screen.findByRole('dialog', { name: 'Hesabat alanlar — Yalnız 3 AZN' })
    await waitFor(() => expect(within(drawer).getByTestId('drill-total')).toHaveTextContent(shown(cards.buyersAzn3Only)))
    const headers = within(drawer).getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(expect.arrayContaining(['User ID', 'Mobil', 'Alınan hesabat', '3 AZN / 6 AZN']))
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

  it('İmtahan: Ümumi = never subscribed + İmtahana qoşulanlar (Aktiv + Balans yoxdur + Deaktiv edib) = the Ümumi panel; no "Naməlum" row', async () => {
    const service = createTestService()
    renderApp({ path: `${PATH}?service=EXAM`, service })
    await ready(2)
    const { total, segments, subscribed } = (await service.getLifecycleSummary({ dataset: 'demo', service: 'EXAM', asOf: AS_OF, population: 'ALL' })).data
    expect(cardValue('total')).toBe(String(total))
    expect(Number(part('NEVER_SUBSCRIBED')) + Number(part('subscribed'))).toBe(total)
    expect(part('NEVER_SUBSCRIBED')).toBe(String(segments.NEVER_SUBSCRIBED))
    const parts = [...document.querySelectorAll('[data-subscribed-part]')].map((li) => [li.dataset.subscribedPart, Number(li.querySelector('[data-value]').dataset.value)])
    expect(parts.map(([id]) => id)).toEqual(['active', 'noBalance', 'deactivated'])
    expect(parts.reduce((n, [, v]) => n + v, 0)).toBe(subscribed.total)
    // the same numbers as the Ümumi panel's İmtahan cards on that day
    const metrics = (await service.getDailyMetrics({ dataset: 'demo', from: AS_OF, to: AS_OF, metricKeys: ['exam_active', 'exam_no_balance', 'exam_inactive', 'exam_total'] })).data
    const m = (k) => metrics.find((x) => x.metricKey === k).value
    expect(parts.map(([, v]) => v)).toEqual([m('exam_active'), m('exam_no_balance'), m('exam_inactive')])
    expect(subscribed.total).toBe(m('exam_total'))
    expect(within(document.querySelector('[data-total-part="subscribed"]')).getAllByText('İmtahana qoşulanlar').length).toBeGreaterThan(0)
    expect(document.querySelector('[data-total-part="UNKNOWN"]')).toBeNull()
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
    // users' lists show when they registered
    expect(within(dialog).getByRole('columnheader', { name: /Qeydiyyat tarixi/ })).toBeInTheDocument()
    expect(within(firstRow).getAllByRole('cell')[2].textContent).toMatch(/^\d{2}\.\d{2}\.\d{4}/)

    fireEvent.click(within(firstRow).getByRole('button', { name: /abunəlik tarixçəsi/ }))
    const timeline = await screen.findByTestId('user-timeline')
    // A returning user has at least two periods and a pause between them.
    await waitFor(() => expect(timeline.querySelectorAll('[data-period]').length).toBeGreaterThanOrEqual(2))
    expect(timeline.querySelectorAll('[data-pause]').length).toBeGreaterThanOrEqual(1)
    fireEvent.click(screen.getByRole('button', { name: 'Siyahıya qayıt' }))
    expect(await screen.findByTestId('drill-total')).toBeInTheDocument()

    // Escape in Info goes back to the list; the next Escape closes the list.
    fireEvent.click(within(screen.getAllByRole('row')[1]).getByRole('button', { name: /abunəlik tarixçəsi/ }))
    await screen.findByTestId('user-timeline')
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(await screen.findByTestId('drill-total')).toBeInTheDocument()
    expect(screen.queryByTestId('user-timeline')).toBeNull()
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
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
    // the search matches the User ID or the phone: the user is found, every row contains the term
    await waitFor(() => expect(Number(within(dialog).getByTestId('drill-total').textContent.replace(/D/g, ''))).toBeLessThan(5))
    const rows = within(dialog).getAllByRole('row').slice(1)
    expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toContain(userId)
    for (const r of rows) expect(r.textContent).toContain(userId)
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

describe('Vəziyyət tarixi (BUG-04, 17.12.2026)', () => {
  it('a date after today: the message is a line of the header, over nothing', async () => {
    renderApp({ path: PATH })
    await ready()
    const input = screen.getByLabelText('Vəziyyət tarixi')
    fireEvent.change(input, { target: { value: '31.12.2026' } })
    fireEvent.blur(input)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Tarix 03.12.2026-dən sonra ola bilməz')
    expect(alert.className).not.toMatch(/absolute|fixed/)
    fireEvent.keyDown(input, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  }, 20_000)
})
