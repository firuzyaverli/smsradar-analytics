import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestService, renderApp } from '@/test/renderApp'
import { downloadXlsx } from '../../excel/download'
import { LIFECYCLE_EXPORT_LIMIT } from '../../services/lifecycle/service'

vi.mock('../../excel/download', () => ({ downloadXlsx: vi.fn() }))
const download = vi.mocked(downloadXlsx)

const PATH = '/analytics/subscription-analytics'

async function openActiveList(service) {
  renderApp({ path: `${PATH}?service=EXAM`, service })
  await screen.findByRole('heading', { name: 'Abunəlik analitikası', level: 1 })
  const button = await waitFor(() => {
    const el = document.querySelector('[data-card="active"] button')
    if (!el) throw new Error('card not ready')
    return el
  })
  const value = Number(document.querySelector('[data-card="active"] [data-value]').getAttribute('data-value'))
  fireEvent.click(button)
  const dialog = await screen.findByRole('dialog')
  await within(dialog).findByTestId('drill-total')
  return { dialog, value }
}

describe('Abunəlik analitikası — Excel export', () => {
  beforeEach(() => download.mockClear())

  it('exports every row of the list (not just the page) with full phones and an info sheet', async () => {
    const { dialog, value } = await openActiveList()
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /Excel export/ }))
    })
    await waitFor(() => expect(download).toHaveBeenCalledTimes(1), { timeout: 8000 })
    const [bytes, fileName] = download.mock.calls[0]
    expect(fileName).toBe('smsradar-abunelik-analitikasi_EXAM_2026-12-03_active.xlsx')

    const mod = await import('exceljs')
    const ExcelJS = mod.default ?? mod
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(bytes)
    const sheet = wb.getWorksheet('Abunəlik analitikası')
    expect(sheet.rowCount).toBe(value + 1)
    expect(sheet.getRow(1).getCell(2).value).toBe('Mobil')
    for (let r = 2; r <= Math.min(10, value + 1); r++) expect(String(sheet.getRow(r).getCell(2).value)).toMatch(/^994\d{9}$/)
    const info = JSON.stringify(wb.getWorksheet('Məlumat').getSheetValues())
    expect(info).toContain('SMSRadar istifadəçi bazası (bütün panellərlə eyni')
    expect(info).toContain('İmtahan')
    expect(info).toContain('Telefon nömrələri tam göstərilir')
  }, 20_000)

  it('over the row limit: shows the limit message, nothing is downloaded', async () => {
    const service = createTestService()
    const real = service.getLifecycleUsers.bind(service)
    service.getLifecycleUsers = async (q) => {
      const res = await real(q)
      return (q.limit ?? 0) > 1000 ? { ...res, data: { rows: [], total: LIFECYCLE_EXPORT_LIMIT + 1 } } : res
    }
    const { dialog } = await openActiveList(service)
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: /Excel export/ }))
    })
    expect(await within(dialog).findByText(/export limitini \(100\s000 sətir\) aşır/)).toBeInTheDocument()
    expect(download).not.toHaveBeenCalled()
  })
})
