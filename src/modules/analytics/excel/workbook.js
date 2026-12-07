/**
 * ExcelJS adapter. The library is loaded lazily (only when a user exports),
 * so it never enters the main bundle. Nothing here logs cell contents or file names.
 */

let excelJs = null

export function loadExcelJs() {
  excelJs ??= import('exceljs').then((mod) => (mod.default ?? mod))
  return excelJs
}

const HEADER_FILL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } }

const ROW_CHUNK = 2000

/**
 * Detail export (spec §12): one table sheet + the info sheet. Rows are added in chunks,
 * yielding to the event loop between chunks so the progress indicator can update.
 * `onProgress` receives 0..1 (1 after the file is serialized).
 */
export async function writeTableXlsx(
  table,
  info,
  onProgress = () => {},
) {
  const ExcelJS = await loadExcelJs()
  const wb = new ExcelJS.Workbook()
  wb.creator = 'SMSRadar Analytics'
  const ws = wb.addWorksheet(table.sheetName, { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = table.columns.map((c) => ({ header: c.header, width: c.width ?? 18 }))
  const header = ws.getRow(1)
  header.font = { bold: true }
  header.eachCell((cell) => {
    cell.fill = HEADER_FILL
  })

  const total = table.rows.length
  for (let i = 0; i < total; i += ROW_CHUNK) {
    ws.addRows(table.rows.slice(i, i + ROW_CHUNK).map((r) => [...r]))
    onProgress(Math.min(i + ROW_CHUNK, total) / Math.max(total, 1) * 0.9)
    await new Promise((resolve) => setTimeout(resolve, 0))
  }

  const infoSheet = wb.addWorksheet('Məlumat')
  infoSheet.getColumn(1).width = 20
  infoSheet.getColumn(2).width = 80
  for (const [k, v] of info) infoSheet.addRow([k, v])
  infoSheet.getColumn(1).font = { bold: true }

  const out = await wb.xlsx.writeBuffer()
  onProgress(1)
  return out instanceof ArrayBuffer ? out : new Uint8Array(out).buffer
}
