import { describe, expect, it } from 'vitest'
import { loadExcelJs, writeTableXlsx } from './workbook'

describe('Excel column types (IMP-02, 17.12.2026)', () => {
  it('dates are dates (Baku time), IDs are numbers, phones stay text', async () => {
    const columns = [
      { header: 'User ID', type: 'id' },
      { header: 'Mobil' },
      { header: 'Vaxt', type: 'datetime' },
      { header: 'Gün', type: 'date' },
      { header: 'Say' },
    ]
    const rows = [
      ['117939', '994777295388', '2026-12-16T20:30:05.900Z', '2026-12-17', 3],
      ['CHG-20261217-1', '', null, '', 0],
      ['1234567890123456', null, undefined, null, null],
      ['007', null, null, null, null],
    ]
    const ExcelJS = await loadExcelJs()
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await writeTableXlsx({ sheetName: 'x', columns, rows }, [['a', 'b']]))
    const ws = wb.getWorksheet('x')
    const at = (a) => ws.getCell(a).value
    expect([at('A2'), at('B2'), at('D2'), at('E2')]).toEqual([117939, '994777295388', new Date('2026-12-17T00:00:00Z'), 3])
    // 20:30 UTC = the next day 00:30 in Baku
    expect(Math.round(at('C2').getTime() / 1000)).toBe(Date.parse('2026-12-17T00:30:05Z') / 1000)
    expect([ws.getCell('C2').numFmt, ws.getCell('D2').numFmt, ws.getCell('A2').numFmt]).toEqual(['dd.mm.yyyy hh:mm:ss', 'dd.mm.yyyy', '0'])
    expect([at('A3'), at('B3'), at('C3'), at('D3')]).toEqual(['CHG-20261217-1', null, null, null])
    // Excel keeps 15 digits; a leading zero would be lost
    expect([at('A4'), at('A5')]).toEqual(['1234567890123456', '007'])
  })
})
