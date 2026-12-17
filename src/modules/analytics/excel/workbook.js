import { wallClockMs } from '../utils/dates'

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

/** Excel formats: the panel's DD.MM.YYYY, but real dates and numbers, so sorting and filters work (IMP-02, 17.12.2026). */
export const DATE_FORMAT = 'dd.mm.yyyy'
const TYPE_FORMATS = { date: DATE_FORMAT, datetime: 'dd.mm.yyyy hh:mm:ss', id: '0' }

/** `YYYY-MM-DD` → the value of a date cell. */
export const excelDate = (date) => new Date(`${date}T00:00:00.000Z`)

/**
 * A value in its column's `type`: 'date' (YYYY-MM-DD) and 'datetime' (an instant, written as Baku
 * time) → an Excel date; 'id' → a number. An ID that is not a plain number ("CHG-…"), starts with 0
 * or is too long for Excel's 15 digits stays text. No type (phones, names, counts) → as it is.
 */
export function excelValue(type, value) {
  // an empty cell is empty, not an empty text: a number column stays numbers only
  if (value === null || value === undefined || value === '') return null
  if (!type) return value
  if (type === 'date') return excelDate(value)
  if (type === 'datetime') return new Date(wallClockMs(value))
  return /^(0|[1-9]\d{0,14})$/.test(value) ? Number(value) : value
}

/**
 * Detail export (spec §12): one table sheet + the info sheet. Rows are added in chunks,
 * yielding to the event loop between chunks so the progress indicator can update.
 * A column's `type` ('date' | 'datetime' | 'id') sets how its raw values are written (excelValue).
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
  ws.columns = table.columns.map((c) => ({ header: c.header, width: c.width ?? 18, ...(c.type ? { style: { numFmt: TYPE_FORMATS[c.type] } } : {}) }))
  const header = ws.getRow(1)
  header.font = { bold: true }
  header.eachCell((cell) => {
    cell.fill = HEADER_FILL
  })

  const total = table.rows.length
  for (let i = 0; i < total; i += ROW_CHUNK) {
    ws.addRows(table.rows.slice(i, i + ROW_CHUNK).map((r) => r.map((v, c) => excelValue(table.columns[c].type, v))))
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
