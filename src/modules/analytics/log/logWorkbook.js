import { DATE_FORMAT, excelDate, loadExcelJs } from '../excel/workbook'
import { LOG_COLUMNS } from '../registry/enums'
import { LOG_COLUMN_LABELS } from '../registry/labels'
import { hasLogColumn } from './logModel'

const fill = (argb) => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } })
const HEAD_FILL = { ACTIVE: fill('FF9BC2E6'), ALL: fill('FFFFE699') }
const CATEGORY_FILL = fill('FF00FFFF')
const CLOSED_FILL = { type: 'pattern', pattern: 'lightUp', fgColor: { argb: 'FF9CA3AF' }, bgColor: { argb: 'FFF3F4F6' } }
const BORDER = { style: 'thin', color: { argb: 'FFD9D9D9' } }

/**
 * Log sheet export in the layout of the user's daily Excel:
 * row 1 = merged day headers, row 2 = "Kateqoriyalar" | Aktiv | Hamısı …, then one row per category.
 */
export async function writeLogXlsx(matrix, info) {
  const ExcelJS = await loadExcelJs()
  const wb = new ExcelJS.Workbook()
  wb.creator = 'SMSRadar Analytics'
  const ws = wb.addWorksheet('Log', { views: [{ state: 'frozen', xSplit: 1, ySplit: 2 }] })
  ws.getColumn(1).width = 32

  matrix.dates.forEach((d, i) => {
    const c = 2 + i * LOG_COLUMNS.length
    ws.mergeCells(1, c, 1, c + LOG_COLUMNS.length - 1)
    const head = ws.getCell(1, c)
    // a real date, shown as everywhere else: 03.12.2026 (BUG-17, 17.12.2026)
    head.value = excelDate(d)
    head.numFmt = DATE_FORMAT
    head.font = { bold: true, size: 12 }
    head.alignment = { horizontal: 'center' }
    LOG_COLUMNS.forEach((col, j) => {
      ws.getColumn(c + j).width = 14
      const cell = ws.getCell(2, c + j)
      cell.value = LOG_COLUMN_LABELS[col]
      cell.fill = HEAD_FILL[col]
      cell.alignment = { horizontal: 'center' }
      cell.border = { top: BORDER, bottom: BORDER, left: BORDER, right: BORDER }
    })
  })

  const corner = ws.getCell(2, 1)
  corner.value = 'Kateqoriyalar'
  corner.fill = CATEGORY_FILL
  corner.font = { bold: true, color: { argb: 'FFFF0000' }, size: 12 }

  matrix.rows.forEach((row, r) => {
    const excelRow = ws.getRow(3 + r)
    excelRow.getCell(1).value = row.label
    row.days.forEach((day, i) => {
      LOG_COLUMNS.forEach((col, j) => {
        const cell = excelRow.getCell(2 + i * LOG_COLUMNS.length + j)
        const v = day[col]?.value
        if (v !== undefined) cell.value = v
        else if (!hasLogColumn(row.category, col)) cell.fill = CLOSED_FILL // a closed cell: hatched as on screen; an empty one is just not Set
        cell.numFmt = '#,##0'
        cell.border = { bottom: BORDER, right: BORDER }
      })
    })
  })

  const infoSheet = wb.addWorksheet('Məlumat')
  infoSheet.getColumn(1).width = 20
  infoSheet.getColumn(2).width = 80
  for (const [k, v] of info) infoSheet.addRow([k, v])

  const out = await wb.xlsx.writeBuffer()
  return out
}
