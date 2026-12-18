import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestService, renderApp } from '@/test/renderApp'
import { downloadXlsx } from '../../excel/download'
import { DEMO_CONFIG } from '../../mock/config'
import { createAnalyticsService } from '../../services/analyticsService'
import { openAnalyticsDb } from '../../storage/db'
import { PERMISSIONS } from '../../registry/enums'
import { MESSAGES } from '../../registry/labels'
import { DETAIL_EXPORT_LIMIT } from './detailModel'

vi.mock('../../excel/download', () => ({ downloadXlsx: vi.fn() }))
const download = vi.mocked(downloadXlsx)
beforeEach(() => {
  download.mockClear()
  sessionStorage.clear()
})

const search = (router) => router.state.location.search
const digits = (s) => Number(s?.replace(/\D/g, ''))
const MONTH = 'from=2026-11-01&to=2026-11-30' // "to" = the last included day

const tableRows = () => within(screen.getByTestId('detail-table')).getAllByRole('row').slice(1)
const firstCellTexts = () => tableRows().map((r) => r.querySelector('td')?.textContent)

async function openPage(path, opts = {}) {
  const utils = renderApp({ path, ...opts })
  await screen.findByTestId('detail-table')
  return utils
}

describe('detail pages — table, sort, pagination (spec §12)', () => {
  it('İstifadəçilər: no header date range, columns, default sort date DESC, 20 rows per page', async () => {
    await openPage(`/analytics/users?${MONTH}`)
    expect(screen.queryByRole('group', { name: 'Tarix intervalı' })).toBeNull()
    expect(screen.getByRole('group', { name: 'Qeydiyyat tarixi' })).toBeInTheDocument()
    const headers = within(screen.getByTestId('detail-table')).getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(['User ID', 'Qeydiyyat tarixi', 'Nömrə', 'Avtomobillər', 'Sürücülük vəsiqələri', 'İmtahan', 'Premium', 'Kart', 'Avto hesabat', 'Loto şansları', 'Operator', 'Status'])
    expect(screen.getByRole('columnheader', { name: /Qeydiyyat tarixi/ })).toHaveAttribute('aria-sort', 'descending')
    expect(tableRows()).toHaveLength(20)
    // the full phone, digits only — like Abunəliklər and the analytics (bug 8)
    for (const row of tableRows()) expect(within(row).getAllByRole('cell')[2]?.textContent).toMatch(/^994\d{9}$/)
  }, 20_000) // first test of the file: builds the DEMO dataset

  it('Loto şansları: a filter like the others; Set writes the total chances to "Loto şansları / Hamısı"', async () => {
    const service = createTestService()
    const { router } = await openPage(`/analytics/users?regTo=2026-11-30`, { service })
    expect(screen.queryByTestId('lottery-total')).toBeNull() // no separate total widget
    expect([...(screen.getByLabelText('Loto şansları')).options].map((o) => o.text)).toEqual(['Hamısı', 'Loto şansı'])
    expect([...(screen.getByLabelText('Kart')).options].map((o) => o.text)).toEqual(['Hamısı', 'Kart əlavə edənlər (Ümumi)', 'Aktiv kart', 'Kartı silinmiş'])
    fireEvent.change(screen.getByLabelText('Loto şansları'), { target: { value: 'WITH' } })
    await waitFor(() => expect(search(router)).toContain('lottery=WITH'))
    fireEvent.click(screen.getByRole('button', { name: /^Loto şansları/ }))
    await waitFor(() => expect(search(router)).toContain('sortBy=lotteryChances'))

    const daily = (await service.getDailyMetrics({ dataset: 'demo', from: '2026-11-30', to: '2026-11-30', metricKeys: ['lottery_chances_total'] })).data
    const expected = daily[0]?.value // = Ümumi panel / Gündəlik statistika "Loto şansları" on 30.11
    expect(expected).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Set' }))
    const dialog = await screen.findByRole('dialog', { name: 'Set — nəticəni Log-a yaz' })
    expect(within(dialog).getByTestId('set-target')).toHaveTextContent('Loto şansları — Hamısı')
    await waitFor(() => expect(digits(within(dialog).getByTestId('set-value').textContent)).toBe(expected))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Set et' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await service.listLogCells('demo')).toMatchObject([{ category: 'CHANCE', column: 'ALL', date: '2026-11-30', value: expected }])
  }, 20_000)

  it('sorting and pagination live in the URL; any filter change resets page to 1', async () => {
    const { router } = await openPage(`/analytics/users?${MONTH}`)
    fireEvent.click(screen.getByRole('button', { name: /^User ID/ }))
    await waitFor(() => expect(search(router)).toContain('sortBy=userId&sortOrder=asc'))
    await waitFor(() => {
      const ids = firstCellTexts().map(Number)
      expect(ids).toEqual([...ids].sort((a, b) => a - b))
    })
    fireEvent.click(screen.getByRole('button', { name: 'Növbəti səhifə' }))
    await waitFor(() => expect(search(router)).toContain('page=2'))
    fireEvent.change(screen.getByLabelText('Səhifədə'), { target: { value: '50' } })
    await waitFor(() => expect(search(router)).toContain('pageSize=50'))
    expect(search(router)).not.toContain('page=2')
    await waitFor(() => expect(tableRows()).toHaveLength(50))

    fireEvent.click(screen.getByRole('button', { name: 'Səhifə 2' }))
    await waitFor(() => expect(search(router)).toContain('page=2'))
    fireEvent.change(screen.getByLabelText('İmtahan'), { target: { value: 'NO_BALANCE' } })
    await waitFor(() => expect(search(router)).toContain('exam=NO_BALANCE'))
    expect(search(router)).not.toMatch(/[?&]page=/)
    // one format (bug 5a, 18.12.2026): always the status names; several add counts ("Aktiv × 2 · Balans yoxdur × 1")
    await waitFor(() => expect(tableRows().every((r) => r.textContent?.includes('Balans yoxdur'))).toBe(true))
    expect(tableRows().some((r) => / × \d/.test(r.textContent ?? ''))).toBe(true)
    expect(tableRows().some((r) => / aktiv \/ /.test(r.textContent ?? ''))).toBe(false)
  }, 15_000)

  it('a page beyond the last one falls back to the last page', async () => {
    const { router } = await openPage(`/analytics/charges?${MONTH}&status=PENDING&page=99999`)
    await waitFor(() => expect(search(router)).not.toContain('page=99999'))
    await waitFor(() => expect(tableRows().length).toBeGreaterThan(0))
  })

  it('Charge əməliyyatları has no search and no ID inputs (user, 18.12.2026)', async () => {
    await openPage(`/analytics/charges?${MONTH}`)
    for (const label of ['Axtarış', 'Transaction ID', 'Subscription ID', 'User ID']) expect(screen.queryByLabelText(label)).toBeNull()
    expect(screen.getByLabelText('Metod')).toBeInTheDocument()
  })

  it('ID filters are exact and stored in the URL (debounced)', async () => {
    const { router } = await openPage(`/analytics/events?${MONTH}&eventGroup=deactivation`)
    const id = within(tableRows()[0]).getAllByRole('cell')[2]?.textContent ?? ''
    fireEvent.change(screen.getByLabelText('Subscription ID'), { target: { value: id } })
    await waitFor(() => expect(search(router)).toContain(`subscriptionId=${id}`))
    await waitFor(() => expect(tableRows().every((r) => within(r).getAllByRole('cell')[2]?.textContent === id)).toBe(true))
    // numeric IDs (User ID, Subscription ID, NV ID — user, 12.12.2026): letters are not typed in at all
    fireEvent.change(screen.getByLabelText('User ID'), { target: { value: '1a2b' } })
    expect(screen.getByLabelText('User ID')).toHaveValue('12')
    expect(search(router)).not.toContain('userId')
  })
})

describe('sensitive search stays out of the URL and storage (spec §9)', () => {
  it('phone, DQN and free-text search filter the table but are never persisted', async () => {
    const { router } = await openPage(`/analytics/vehicles?${MONTH}&page=2`)
    const plate = within(tableRows()[0]).getAllByRole('cell')[3]?.textContent ?? ''
    fireEvent.change(screen.getByLabelText('DQN'), { target: { value: plate.toLowerCase() } })
    fireEvent.change(screen.getByLabelText('Mobil'), { target: { value: '994' } })
    fireEvent.change(screen.getByLabelText('Axtarış'), { target: { value: plate.slice(0, 2) } })
    await waitFor(() => expect(tableRows().every((r) => r.textContent?.includes(plate))).toBe(true))
    // Page reset to 1, but no sensitive value anywhere.
    expect(search(router)).toBe(`?${MONTH}`)
    const stored = JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage })
    expect(stored).not.toContain(plate)
    expect(stored.toLowerCase()).not.toContain(plate.toLowerCase())
  })

  it('a full phone number finds its user (every list shows the full number)', async () => {
    await openPage(`/analytics/users?${MONTH}`)
    const [id, , phone] = within(tableRows()[0]).getAllByRole('cell').map((c) => c.textContent ?? '')
    fireEvent.change(screen.getByLabelText('Axtarış'), { target: { value: phone } })
    await waitFor(() => expect(firstCellTexts()).toContain(id))
    expect(screen.queryByText(/səlahiyyətli backend/)).toBeNull()
    fireEvent.change(screen.getByLabelText('Axtarış'), { target: { value: '050 123 45 67 89' } })
    expect(await screen.findByText('Seçilmiş filtrlərə uyğun nəticə yoxdur')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Filtrləri sıfırla' })[0])
    await screen.findByTestId('detail-table')
    expect(screen.getByLabelText('Axtarış')).toHaveValue('')
  })
})

describe('page header and tables (all tabs)', () => {
  it.each([
    ['/analytics/dashboard', 'Ümumi panel'],
    ['/analytics/users', 'Ümumi statistika'],
    ['/analytics/subscriptions', 'Abunəliklər'],
    ['/analytics/vehicles', 'Avtomobillər'],
    ['/analytics/charges', 'Charge əməliyyatları'],
  ])('%s: title only — no description, source, "Son yenilənmə" or "Cari gün" banner', async (path, title) => {
    renderApp({ path }) // whole DEMO range — includes today
    const heading = await screen.findByRole('heading', { level: 1, name: title })
    expect(heading.nextElementSibling).toBeNull()
    await waitFor(() => expect(screen.queryByText(/Son yenilənmə|Mənbə:/)).toBeNull())
    expect(screen.queryByText('Cari gün — ilkin məlumat')).toBeNull()
  }, 30_000)

  it.each(['users', 'vehicles', 'charges'])('%s table has no Info column or row button', async (page) => {
    await openPage(`/analytics/${page}?${MONTH}`)
    expect(within(screen.getByTestId('detail-table')).queryByRole('columnheader', { name: 'Info' })).toBeNull()
    expect(screen.queryByRole('button', { name: /ətraflı məlumat/ })).toBeNull()
  })
})

describe('Abunəliklər', () => {
  it('opens on Avtomobillər: a row per vehicle with User ID, full phone, plate, status; no Avto hesabat', async () => {
    await openPage(`/analytics/subscriptions?${MONTH}`)
    expect(screen.queryByRole('group', { name: 'Görünüş' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Status —|^Hadisələr$|^İstifadəçi üzrə$/ })).toBeNull()
    expect(screen.getByRole('tab', { name: 'Avtomobillər' })).toHaveAttribute('aria-selected', 'true')
    const headers = within(screen.getByTestId('detail-table')).getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers).toEqual(['User ID', 'Mobil', 'Maşın nömrəsi', 'Status'])
    expect(screen.queryByLabelText('Avto hesabat')).toBeNull()
    expect(screen.getByLabelText('Maşın nömrəsi')).toBeInTheDocument()
    // no free-text search and no User ID filter on Abunəliklər
    expect(screen.queryByLabelText('Axtarış')).toBeNull()
    expect(screen.queryByLabelText('User ID')).toBeNull()
    await waitFor(() => expect(tableRows().length).toBeGreaterThan(0))
    const cells = within(tableRows()[0]).getAllByRole('cell').map((c) => c.textContent)
    expect(cells[1]).toMatch(/^994\d{9}$/)
    expect(cells[2]).toMatch(/^\d{2}-[A-Z]{2}-\d{3}$/)
    // only Aktiv and Balans yoxdur are listed (Gözləmədə is shown as Balans yoxdur — one name, bug 13); the Status filter narrows to one of them
    expect([...screen.getByLabelText('Status').options].map((o) => o.text)).toEqual(['Hamısı', 'Aktiv', 'Balans yoxdur'])
    const statusCells = () => tableRows().map((r) => within(r).getAllByRole('cell')[3]?.textContent)
    expect(statusCells().every((s) => ['Aktiv', 'Balans yoxdur'].includes(s))).toBe(true)
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'NO_BALANCE' } })
    await waitFor(() => expect(statusCells().length).toBeGreaterThan(0))
    await waitFor(() => expect(statusCells().every((s) => s === 'Balans yoxdur')).toBe(true))
  }, 20_000)

  it('no "Hamısı" tab; other tabs show only that service per user (full phone)', async () => {
    const { router } = await openPage(`/analytics/subscriptions?${MONTH}&service=VEHICLES`)
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent)
    expect(tabs).toEqual(['Avtomobillər', 'Premium', 'İmtahan', 'Vəsiqələr'])
    const headers = () => within(screen.getByTestId('detail-table')).getAllByRole('columnheader').map((h) => h.textContent)
    fireEvent.click(screen.getByRole('tab', { name: 'Premium' }))
    await waitFor(() => expect(search(router)).toBe(`?${MONTH}&service=PREMIUM`))
    expect(screen.getByRole('tab', { name: 'Premium' })).toHaveAttribute('aria-selected', 'true')
    await waitFor(() => expect(headers()).toEqual(['User ID', 'Mobil', 'Premium']))
    expect(screen.queryByLabelText('Maşın nömrəsi')).toBeNull()
    await waitFor(() => expect(tableRows().every((r) => within(r).getAllByRole('cell')[2]?.textContent !== '—')).toBe(true))
    expect(tableRows().every((r) => /^994\d{9}$/.test(within(r).getAllByRole('cell')[1]?.textContent ?? ''))).toBe(true)
    fireEvent.click(screen.getByRole('tab', { name: 'Avtomobillər' }))
    await waitFor(() => expect(headers()).toEqual(['User ID', 'Mobil', 'Maşın nömrəsi', 'Status']))
  }, 20_000)

  it('old view/event params and unlisted statuses are dropped from the URL', async () => {
    const { router } = await openPage(`/analytics/subscriptions?${MONTH}&view=events&eventGroup=deactivation&status=INACTIVE`)
    await waitFor(() => expect(search(router)).toBe(`?${MONTH}`))
  })
})

describe('availability and permissions', () => {
  it.each(['users', 'vehicles', 'subscriptions', 'charges'])('IMPORTED %s → detail unavailable, no table', async (page) => {
    const service = createTestService()
    await service.importDailyMetrics([{ date: '2026-11-01', metricKey: 'exam_total', value: 1 }], { policy: 'keep' })
    renderApp({ path: `/analytics/${page}?dataset=imported`, service })
    expect(await screen.findByText(MESSAGES.detailUnavailableForDataset)).toBeInTheDocument()
    expect(screen.queryByTestId('detail-table')).toBeNull()
  })

  it('a DEMO range without detail data shows the no-data state', async () => {
    renderApp({ path: '/analytics/vehicles?from=2025-05-01&to=2025-05-05' })
    expect(await screen.findByText(MESSAGES.noDataInRange)).toBeInTheDocument()
  })

  it.each(['users', 'vehicles', 'subscriptions', 'charges'])('%s is blocked without analytics.view_details', async (page) => {
    renderApp({ path: `/analytics/${page}`, permissions: PERMISSIONS.filter((p) => p !== 'analytics.view_details') })
    expect(await screen.findByRole('heading', { name: 'Giriş qadağandır' })).toBeInTheDocument()
  })

  it('export button needs analytics.export', async () => {
    await openPage(`/analytics/charges?${MONTH}`, { permissions: PERMISSIONS.filter((p) => p !== 'analytics.export') })
    expect(screen.queryByRole('button', { name: /Excel export/ })).toBeNull()
  })

  it('a service error shows the error state with retry', async () => {
    const service = createTestService()
    let fail = true
    const real = service.getChargeAttempts.bind(service)
    service.getChargeAttempts = (q) => (fail ? Promise.reject(new Error('boom')) : real(q))
    renderApp({ path: `/analytics/charges?${MONTH}`, service })
    const retry = await screen.findByRole('button', { name: 'Yenidən cəhd et' })
    fail = false
    fireEvent.click(retry)
    await screen.findByTestId('detail-table')
  })
})

describe('detail export', () => {
  it('exports all filtered rows (not just the page) with full phones and no search values', async () => {
    await openPage(`/analytics/charges?${MONTH}&status=FAILED`)
    const total = Number(screen.getByText(/^1–20 \//).textContent?.split('/')[1]?.replace(/\D/g, ''))
    fireEvent.change(screen.getByLabelText('Mobil'), { target: { value: '5' } })
    await waitFor(() => expect(Number(screen.getByText(/^1–\d+ \//).textContent?.split('/')[1]?.replace(/\D/g, ''))).toBeLessThan(total))
    const filtered = Number(screen.getByText(/^1–\d+ \//).textContent?.split('/')[1]?.replace(/\D/g, ''))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Excel export/ }))
    })
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1), { timeout: 8000 })
    const [bytes, fileName] = download.mock.calls[0]
    expect(fileName).toBe('smsradar-charge-emeliyyatlari_demo_2026-11-01_2026-11-30.xlsx')

    const mod = await import('exceljs')
    const ExcelJS = mod.default ?? mod
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(bytes)
    const sheet = wb.getWorksheet('Charge əməliyyatları')
    expect(sheet?.rowCount).toBe(filtered + 1)
    expect(sheet?.getRow(1).getCell(4).value).toBe('Mobil')
    for (let r = 2; r <= Math.min(10, filtered + 1); r++) expect(String(sheet?.getRow(r).getCell(4).value)).toMatch(/^994\d{9}$/)
    const info = wb.getWorksheet('Məlumat')
    const infoText = JSON.stringify(info?.getSheetValues())
    expect(infoText).toContain('Uğursuz')
    expect(infoText).toContain('Tətbiq edilib (axtarış dəyəri faylda saxlanmır)')
  }, 20_000)

  it('over the row limit: asks to narrow the interval, nothing is downloaded', async () => {
    const service = createTestService()
    const real = service.getChargeAttempts.bind(service)
    service.getChargeAttempts = async (q) => {
      const res = await real(q)
      return (q.pageSize ?? 0) > 100 ? { ...res, data: { rows: [], total: DETAIL_EXPORT_LIMIT + 1 } } : res
    }
    await openPage(`/analytics/charges?${MONTH}`, { service })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Excel export/ }))
    })
    expect(await screen.findByText(/export limitini \(100\s000 sətir\) aşır/)).toBeInTheDocument()
    expect(download).not.toHaveBeenCalled()
  })
})

describe('İstifadəçilər — admin filters', () => {
  it('İmtahan / Premium / Status selects and the Qeydiyyat tarixi from/to range live in the URL', async () => {
    const { router } = await openPage(`/analytics/users?regFrom=2026-11-20`)
    const range = screen.getByRole('group', { name: 'Qeydiyyat tarixi' })
    expect(within(range).getByLabelText('Qeydiyyat tarixi — başlanğıc')).toHaveValue('20.11.2026')
    expect(within(range).getByLabelText('Qeydiyyat tarixi — son')).toHaveValue('')

    fireEvent.change(screen.getByLabelText('İmtahan'), { target: { value: 'NO_BALANCE' } })
    await waitFor(() => expect(search(router)).toContain('exam=NO_BALANCE'))
    fireEvent.change(screen.getByLabelText('Premium'), { target: { value: 'ACTIVE' } })
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'ACTIVE' } })
    await waitFor(() => expect(search(router)).toContain('status=ACTIVE&exam=NO_BALANCE&premium=ACTIVE&regFrom=2026-11-20'))

    fireEvent.click(screen.getByRole('button', { name: 'Qeydiyyat tarixi — başlanğıc — təmizlə' }))
    await waitFor(() => expect(search(router)).not.toContain('regFrom'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Filtrləri sıfırla' })[0])
    await waitFor(() => expect(search(router)).toBe(''))
  })
})

describe('İstifadəçilər — Set → Log sheet', () => {
  const cellOf = (category, dayIndex, column) => {
    const row = screen.getByTestId('log-sheet').querySelector(`tr[data-category="${category}"]`)
    return row?.querySelectorAll('td')[dayIndex * 2 + (column === 'ACTIVE' ? 0 : 1)]
  }

  it('only "to" chosen; Premium: Aktiv filter → Set suggests "Premium istifadəçiləri / Aktiv" and writes that cell', async () => {
    const service = createTestService()
    const { router } = await openPage(`/analytics/users?regTo=2026-11-20&premium=ACTIVE`, { service })
    const page = (await service.getUserRegistrations({ dataset: 'demo', from: '2000-01-01', to: '2026-11-20', services: { PREMIUM: 'ACTIVE' }, page: 1, pageSize: 1_000_000 })).data
    // the list shows users; the Set value is their active Premium subscriptions (= the day's "Premium — aktiv")
    const daily = (await service.getDailyMetrics({ dataset: 'demo', from: '2026-11-20', to: '2026-11-20', metricKeys: ['premium_active'] })).data
    const expected = page.sums?.PREMIUM
    expect(expected).toBe(daily[0]?.value)
    expect(expected).toBeGreaterThan(0)
    await waitFor(() => expect(digits(screen.getByText(/^1–\d+ \//).textContent?.split('/')[1])).toBe(page.total))

    fireEvent.click(screen.getByRole('button', { name: 'Set' }))
    const dialog = await screen.findByRole('dialog', { name: 'Set — nəticəni Log-a yaz' })
    expect(within(dialog).getByText('20.11.2026')).toBeInTheDocument()
    expect(within(dialog).getByText('Qeydiyyat tarixi: 20.11.2026-dək · Premium: Aktiv')).toBeInTheDocument()
    await waitFor(() => expect(digits(within(dialog).getByTestId('set-value').textContent)).toBe(expected))
    // the cell comes from the filters — no category / column pickers
    expect(within(dialog).getByTestId('set-target')).toHaveTextContent('Premium istifadəçiləri — Aktiv')
    expect(within(dialog).queryByRole('combobox')).toBeNull()
    expect(within(dialog).queryByRole('radio')).toBeNull()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Set et' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(await screen.findByRole('button', { name: 'Log-a bax' }))
    await waitFor(() => expect(search(router)).toContain('view=log'))

    const sheet = await screen.findByTestId('log-sheet')
    expect(within(sheet).getByRole('columnheader', { name: /20\.11\.2026/ })).toBeInTheDocument()
    // All 9 template rows, only the chosen cell filled.
    expect(sheet.querySelectorAll('tbody tr')).toHaveLength(9)
    expect(digits(cellOf('PREMIUM_USERS', 0, 'ACTIVE')?.textContent)).toBe(expected)
    // an empty cell reads "—" (user, 12.12.2026)
    expect(cellOf('PREMIUM_USERS', 0, 'ALL')?.querySelector('[data-empty]')).not.toBeNull()
    expect(cellOf('EXAM', 0, 'ACTIVE')?.querySelector('[data-empty]')).not.toBeNull()
  }, 20_000)

  it.each([
    ['status=ACTIVE', 'no Premium / İmtahan / Avto hesabat filter'],
    ['exam=ACTIVE&report=AZN_3', 'İmtahan + Avto hesabat together'],
  ])('%s (%s): no Log row matches — Set is disabled and the dialog says why', async (query) => {
    const service = createTestService()
    await openPage(`/analytics/users?regTo=2026-11-30&${query}`, { service })
    fireEvent.click(screen.getByRole('button', { name: 'Set' }))
    const dialog = await screen.findByRole('dialog', { name: 'Set — nəticəni Log-a yaz' })
    await waitFor(() => expect(digits(within(dialog).getByTestId('set-value').textContent)).toBeGreaterThan(0))
    expect(within(dialog).getByText(/heç bir sətrə uyğun gəlmir/)).toBeInTheDocument()
    expect(within(dialog).queryByTestId('set-target')).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Set et' })).toBeDisabled()
    expect(await service.listLogCells('demo')).toEqual([])
  }, 20_000)

  it.each([
    ['ACTIVE', 'Avtomobillər — Aktiv', 'ACTIVE'],
    ['OPEN', 'Avtomobillər — Hamısı', 'ALL'],
  ])('Avtomobillər %s → its Log cell', async (status, label, column) => {
    const service = createTestService()
    const { router } = await openPage(`/analytics/users?regTo=2026-11-30`, { service })
    fireEvent.change(screen.getByLabelText('Avtomobillər'), { target: { value: status } })
    await waitFor(() => expect(search(router)).toContain(`vehicles=${status}`))
    fireEvent.click(screen.getByRole('button', { name: 'Set' }))
    const dialog = await screen.findByRole('dialog', { name: 'Set — nəticəni Log-a yaz' })
    expect(within(dialog).getByTestId('set-target')).toHaveTextContent(label)
    const save = within(dialog).getByRole('button', { name: 'Set et' })
    await waitFor(() => expect(save).toBeEnabled())
    fireEvent.click(save)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await service.listLogCells('demo')).toMatchObject([{ category: 'VEHICLES', column, date: '2026-11-30' }])
  }, 20_000)

  it('Avto hesabat 3 AZN filter → "Avto hesabat — 3 AZN / Hamısı" = the 3 AZN reports sold by the day', async () => {
    const service = createTestService()
    await openPage(`/analytics/users?regTo=2026-11-30&report=AZN_3`, { service })
    fireEvent.click(screen.getByRole('button', { name: 'Set' }))
    const dialog = await screen.findByRole('dialog', { name: 'Set — nəticəni Log-a yaz' })
    expect(within(dialog).getByTestId('set-target')).toHaveTextContent('Avto hesabat — 3 AZN — Hamısı')
    const save = within(dialog).getByRole('button', { name: 'Set et' })
    await waitFor(() => expect(save).toBeEnabled())
    fireEvent.click(save)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const metric = (await service.getDailyMetrics({ dataset: 'demo', from: '2026-11-30', to: '2026-11-30', metricKeys: ['auto_report_azn3'] })).data[0].value
    expect(await service.listLogCells('demo')).toMatchObject([{ category: 'AUTO_REPORT_AZN3', column: 'ALL', date: '2026-11-30', value: metric }])
  }, 20_000)

  it('Log tab: empty template; Excel export; clearing a day', async () => {
    const service = createTestService()
    const view = renderApp({ path: '/analytics/users?view=log', service })
    const empty = await screen.findByTestId('log-sheet')
    expect(empty.querySelectorAll('tbody tr')).toHaveLength(9)
    expect(within(empty).getByRole('rowheader', { name: 'Premium + İmtahan aktiv' })).toBeInTheDocument()
    // single-field rows (Kart, Loto, ...) have only Hamısı; their Aktiv cell is closed
    expect(empty.querySelectorAll('tr[data-category="CARD_CUSTOMERS"] td[data-closed]')).toHaveLength(1)
    expect(empty.querySelectorAll('tr[data-category="EXAM"] td[data-closed]')).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Excel export' })).toBeDisabled()
    view.unmount()

    const cell = (date, value) => ({
      datasetId: 'demo',
      category: 'EXAM',
      column: 'ACTIVE',
      date,
      value,
      filters: 'İmtahan: Aktiv',
      savedAt: '2026-12-01T10:00:00.000Z',
    })
    await service.saveLogCell(cell('2026-12-01', 7))
    await service.saveLogCell(cell('2026-12-02', 9))
    renderApp({ path: '/analytics/users?view=log', service })
    await waitFor(() => expect(cellOf('EXAM', 1, 'ACTIVE')?.textContent).toBe('9'))
    expect(cellOf('EXAM', 0, 'ACTIVE')?.getAttribute('title')).toMatch(/^İmtahan: Aktiv · Set:/)

    fireEvent.click(screen.getByRole('button', { name: 'Excel export' }))
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1))
    expect(download.mock.calls[0]?.[1]).toBe('smsradar-log_demo_2026-12-02.xlsx')

    fireEvent.click(screen.getByRole('button', { name: '01.12.2026 gününü təmizlə' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Təmizlə' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: '01.12.2026 gününü təmizlə' })).toBeNull())
    expect((await service.listLogCells('demo')).map((c) => c.date)).toEqual(['2026-12-02'])
  })

  it('Log: cells Set from an older demo data version are kept and marked as old data', async () => {
    const db = openAnalyticsDb(`stale-log-${Math.random()}`)
    const serviceOf = (version) => createAnalyticsService({ getDb: () => db, now: () => new Date('2026-12-02T10:00:00.000Z'), demoConfig: { ...DEMO_CONFIG, baseUsers: 300, version } })
    const cell = (date, value) => ({ datasetId: 'demo', category: 'EXAM', column: 'ACTIVE', date, value, filters: 'İmtahan: Aktiv', savedAt: `${date}T10:00:00.000Z` })
    await serviceOf(DEMO_CONFIG.version - 1).saveLogCell(cell('2026-12-01', 7))
    const service = serviceOf(DEMO_CONFIG.version)
    await service.saveLogCell(cell('2026-12-02', 9))
    expect((await service.listLogCells('demo')).map((c) => [c.date, Boolean(c.stale)])).toEqual([
      ['2026-12-01', true],
      ['2026-12-02', false],
    ])
    renderApp({ path: '/analytics/users?view=log', service })
    await waitFor(() => expect(cellOf('EXAM', 1, 'ACTIVE')?.textContent).toBe('9'))
    // kept, shown, marked; the new one is not
    expect(cellOf('EXAM', 0, 'ACTIVE')).toHaveAttribute('data-stale')
    expect(cellOf('EXAM', 0, 'ACTIVE')?.getAttribute('title')).toMatch(/^Köhnə data/)
    expect(cellOf('EXAM', 1, 'ACTIVE')).not.toHaveAttribute('data-stale')
    expect(document.querySelector('[data-stale-days]')).toHaveAttribute('data-stale-days', '2026-12-01')
    expect(document.querySelector('[data-stale-days]')).toHaveTextContent('01.12.2026 tarixli boz yazılar köhnə dataya aiddir')
  })
})

describe('bug list of 17.12.2026', () => {
  const type = (input, value) => {
    fireEvent.change(input, { target: { value } })
    fireEvent.blur(input)
  }

  it('BUG-05/06: a wrong Qeydiyyat tarixi is explained at the bottom of the toolbar; "Filtrləri sıfırla" clears it', async () => {
    await openPage('/analytics/users')
    expect(screen.queryByRole('button', { name: 'Filtrləri sıfırla' })).toBeNull()
    type(screen.getByLabelText('Qeydiyyat tarixi — başlanğıc'), '31.02.2026')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Belə tarix yoxdur')
    expect(within(screen.getByRole('group', { name: 'Qeydiyyat tarixi' })).queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Filtrləri sıfırla' }))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(screen.getByLabelText('Qeydiyyat tarixi — başlanğıc')).toHaveValue('')
  }, 20_000)

  it('BUG-02: Silinən on one day says that the list is the state at the end of the day', async () => {
    await openPage('/analytics/subscriptions?service=LICENSES&from=2026-12-02&to=2026-12-02&status=DELETED')
    const note = document.querySelector('[data-list-note]')
    expect(note).toHaveTextContent('Siyahı 02.12.2026 gününün sonuna olan vəziyyətdir')
    expect(note).toHaveTextContent('Seçilmiş interval ərzində')
  }, 20_000)

  it('BUG-07: the cards of Charge əməliyyatları say that they follow only the date', async () => {
    await openPage(`/analytics/charges?${MONTH}&status=SUCCESS`)
    expect(await screen.findByText(/Kartlar yalnız seçilmiş tarixə görədir/)).toBeInTheDocument()
  }, 20_000)

  it('BUG-13: in the Log a closed cell is hatched without "—"; "—" is only an open cell that is not Set yet', async () => {
    renderApp({ path: '/analytics/users?view=log' })
    const sheet = await screen.findByTestId('log-sheet')
    const closed = [...sheet.querySelectorAll('td[data-closed]')]
    const open = [...sheet.querySelectorAll('td:not([data-closed])')]
    expect(closed.length).toBeGreaterThan(0)
    expect(closed.every((td) => td.textContent === 'Tətbiq olunmur')).toBe(true)
    expect(open.every((td) => td.textContent.includes('—'))).toBe(true)
    expect(screen.getByRole('list', { name: 'Xanaların izahı' })).toHaveTextContent('hələ Set edilməyib')
  }, 20_000)

  it('BUG-16: the Log opens at its last day', async () => {
    const width = vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(4000)
    renderApp({ path: '/analytics/users?view=log' })
    expect((await screen.findByTestId('log-sheet')).scrollLeft).toBe(4000)
    width.mockRestore()
  }, 20_000)
})
