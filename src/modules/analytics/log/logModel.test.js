import { describe, expect, it } from 'vitest'
import { loadExcelJs } from '../excel/workbook'
import { LOG_CATEGORIES } from '../registry/enums'
import { deleteLogCells, openAnalyticsDb, readLogCells, saveLogCell } from '../storage/db'
import { logTargetProblem, suggestLogTarget } from '../pages/Users/setTarget'
import { ALL_ONLY_CATEGORIES, buildLogMatrix, CONTINUOUS_DAYS_MAX, hasLogColumn, logCell } from './logModel'
import { writeLogXlsx } from './logWorkbook'

const cell = (category, date, column, value) =>
  logCell({ dataset: 'demo', target: { category, column }, date, value, filters: 'f', savedAt: new Date('2026-12-02T10:00:00Z') })

describe('Log sheet model', () => {
  it('empty log = ready template: all 9 categories, today as the only day', () => {
    const m = buildLogMatrix([], '2026-12-03')
    expect(m.rows.map((r) => r.category)).toEqual([...LOG_CATEGORIES])
    expect(m.rows.map((r) => r.label)).toEqual([
      'Avtomobillər',
      'Premium istifadəçiləri',
      'İmtahan istifadəçiləri',
      'Vəsiqələr',
      'Kart müştəriləri',
      'Avto hesabat — 3 AZN',
      'Avto hesabat — 6 AZN',
      'Loto şansları',
      'Premium + İmtahan aktiv',
    ])
    expect(m.dates).toEqual(['2026-12-03'])
    expect(m.filled).toBe(0)
  })

  it('cells land in category × day × Aktiv/Hamısı; days are continuous between the first and last value', () => {
    const m = buildLogMatrix([cell('PREMIUM_USERS', '2026-12-01', 'ACTIVE', 104_866), cell('PREMIUM_USERS', '2026-12-03', 'ALL', 135_909)], '2026-12-03')
    expect(m.dates).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
    const premium = m.rows.find((r) => r.category === 'PREMIUM_USERS')
    expect(premium?.days.map((d) => [d.ACTIVE?.value ?? null, d.ALL?.value ?? null])).toEqual([
      [104_866, null],
      [null, null],
      [null, 135_909],
    ])
  })

  it('Avto hesabat is logged per package (3 AZN, 6 AZN) with no total row; cells of removed categories are ignored', () => {
    const old = cell('REMOVED_CATEGORY', '2026-12-01', 'ALL', 1)
    const m = buildLogMatrix(
      [cell('AUTO_REPORT_AZN3', '2026-12-01', 'ALL', 120), cell('AUTO_REPORT_AZN6', '2026-12-01', 'ALL', 45), old],
      '2026-12-01',
    )
    const row = (c) => m.rows.find((r) => r.category === c)
    expect(row('AUTO_REPORT_AZN3')?.days[0]?.ALL?.value).toBe(120)
    expect(row('AUTO_REPORT_AZN6')?.days[0]?.ALL?.value).toBe(45)
    expect(row('REMOVED_CATEGORY')).toBeUndefined()
    expect(m.filled).toBe(2)
  })

  it('long spans keep only days that have a value', () => {
    const m = buildLogMatrix([cell('EXAM', '2026-01-01', 'ALL', 1), cell('EXAM', '2026-12-01', 'ALL', 2)], '2026-12-03')
    expect(CONTINUOUS_DAYS_MAX).toBeLessThan(330)
    expect(m.dates).toEqual(['2026-01-01', '2026-12-01'])
  })
})

describe('single-field rows (Kart, Loto, Avto hesabat — Hamısı; Premium + İmtahan aktiv — Aktiv)', () => {
  it('only Hamısı: an Aktiv value (e.g. from an older version) is ignored', () => {
    const m = buildLogMatrix([cell('CARD_CUSTOMERS', '2026-11-30', 'ACTIVE', 5), cell('CARD_CUSTOMERS', '2026-11-30', 'ALL', 7), cell('EXAM', '2026-11-30', 'ACTIVE', 3)], '2026-12-03')
    const day = (c) => m.rows.find((r) => r.category === c)?.days[0]
    expect(day('CARD_CUSTOMERS')?.ACTIVE).toBeNull()
    expect(day('CARD_CUSTOMERS')?.ALL?.value).toBe(7)
    expect(day('EXAM')?.ACTIVE?.value).toBe(3)
    expect(m.filled).toBe(2)
  })

  it('a Set never targets their Aktiv cell', () => {
    const filters = [{ card: 'ADDED' }, { lottery: 'WITH' }, { report: 'AZN_3' }, { report: 'AZN_6' }, { card: 'ADDED', status: 'ACTIVE' }]
    for (const f of filters) {
      const t = suggestLogTarget(f)
      expect(t && ALL_ONLY_CATEGORIES.includes(t.category)).toBe(true)
      expect(t?.column).toBe('ALL')
    }
    // "Premium + İmtahan aktiv" has only the Aktiv column (user, 13.12.2026)
    expect(suggestLogTarget({ exam: 'ACTIVE', premium: 'ACTIVE' })).toEqual({ category: 'PREMIUM_EXAM_ACTIVE', column: 'ACTIVE' })
  })
})

describe('Set suggestion from İstifadəçilər filters', () => {
  it.each([
    [{ premium: 'ACTIVE' }, { category: 'PREMIUM_USERS', column: 'ACTIVE' }],
    [{ premium: 'NO_BALANCE' }, null],
    [{ premium: 'OPEN' }, { category: 'PREMIUM_USERS', column: 'ALL' }],
    [{ exam: 'ACTIVE', status: 'ACTIVE' }, { category: 'EXAM', column: 'ACTIVE' }],
    [{ exam: 'ACTIVE', premium: 'ACTIVE' }, { category: 'PREMIUM_EXAM_ACTIVE', column: 'ACTIVE' }],
    [{ exam: 'ACTIVE', premium: 'INACTIVE' }, null],
    [{ report: 'AZN_3' }, { category: 'AUTO_REPORT_AZN3', column: 'ALL' }],
    [{ report: 'AZN_6', status: 'ACTIVE' }, { category: 'AUTO_REPORT_AZN6', column: 'ALL' }],
    [{ report: 'AZN_6', premium: 'ACTIVE' }, null],
    [{ status: 'ACTIVE' }, null],
    [{ vehicles: 'ACTIVE' }, { category: 'VEHICLES', column: 'ACTIVE' }],
    [{ vehicles: 'OPEN' }, { category: 'VEHICLES', column: 'ALL' }],
    [{ vehicles: 'INACTIVE' }, null],
    [{ exam: 'PENDING' }, null],
    [{ licenses: 'ACTIVE', status: 'ACTIVE' }, { category: 'DRIVING_LICENSES', column: 'ACTIVE' }],
    [{ vehicles: 'ACTIVE', licenses: 'ACTIVE' }, null],
    [{ exam: 'ACTIVE', premium: 'ACTIVE', vehicles: 'ACTIVE' }, null],
    [{ licenses: 'ACTIVE', report: 'AZN_3' }, null],
    [{ card: 'ADDED' }, { category: 'CARD_CUSTOMERS', column: 'ALL' }],
    [{ card: 'ADDED', status: 'ACTIVE' }, { category: 'CARD_CUSTOMERS', column: 'ALL' }],
    [{ card: 'ADDED', premium: 'ACTIVE' }, null],
    [{ lottery: 'WITH' }, { category: 'CHANCE', column: 'ALL' }],
    [{ lottery: 'WITH', status: 'ACTIVE' }, { category: 'CHANCE', column: 'ALL' }],
    [{ lottery: 'WITH', premium: 'ACTIVE' }, null],
  ])('%o → %o', (params, expected) => {
    expect(suggestLogTarget(params)).toEqual(expected)
  })

  it.each([
    [{ vehicles: 'ACTIVE' }, null],
    [{}, /Sahə seçilməyib/],
    [{ vehicles: 'ACTIVE', premium: 'ACTIVE' }, /Bir neçə sahə seçilib \(Avtomobillər, Premium\)/],
    [{ vehicles: 'ACTIVE', lottery: 'WITH' }, /Avtomobillər, Loto şansları/],
    [{ vehicles: 'NO_BALANCE' }, /Avtomobillər: "Balans yoxdur" Log-a yazılmır/],
    [{ exam: 'ACTIVE', premium: 'INACTIVE' }, /ikisi də Aktiv/],
  ])('why %o matches no row', (params, expected) => {
    const problem = logTargetProblem(params)
    if (expected === null) expect(problem).toBeNull()
    else expect(problem).toMatch(expected)
  })
})

describe('Log storage (IndexedDB)', () => {
  it('same category + day + column overwrites; deleting a day keeps other days; datasets are isolated', async () => {
    const db = await openAnalyticsDb(`log-db-${Math.random()}`)
    await saveLogCell(db, cell('EXAM', '2026-12-01', 'ACTIVE', 10))
    await saveLogCell(db, cell('EXAM', '2026-12-01', 'ALL', 20))
    await saveLogCell(db, cell('EXAM', '2026-12-02', 'ACTIVE', 11))
    await saveLogCell(db, cell('EXAM', '2026-12-01', 'ACTIVE', 99))
    const all = await readLogCells(db, 'demo')
    expect(all).toHaveLength(3)
    expect(all.find((c) => c.date === '2026-12-01' && c.column === 'ACTIVE')?.value).toBe(99)
    expect(await readLogCells(db, 'imported')).toEqual([])

    await deleteLogCells(db, 'demo', { date: '2026-12-01' })
    expect((await readLogCells(db, 'demo')).map((c) => [c.date, c.value])).toEqual([['2026-12-02', 11]])
  })
})

describe('Log Excel export — the layout of the user sheet', () => {
  it('row 1 merged days, row 2 Kateqoriyalar | Aktiv | Hamısı, one row per category, empty cells blank', async () => {
    const m = buildLogMatrix([cell('PREMIUM_USERS', '2026-12-01', 'ACTIVE', 104_866), cell('PREMIUM_USERS', '2026-12-02', 'ALL', 135_909)], '2026-12-02')
    const bytes = await writeLogXlsx(m, [['Hesabat', 'Log (Set)']])
    const ExcelJS = await loadExcelJs()
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(bytes)
    const ws = wb.getWorksheet('Log')
    if (!ws) throw new Error('no Log sheet')
    expect([ws.getCell('B1').value, ws.getCell('B1').numFmt]).toEqual([new Date('2026-12-01T00:00:00Z'), 'dd.mm.yyyy'])
    expect(ws.getCell('B1').isMerged && ws.getCell('C1').isMerged).toBe(true)
    expect(ws.getCell('D1').value).toEqual(new Date('2026-12-02T00:00:00Z'))
    expect([ws.getCell('A2').value, ws.getCell('B2').value, ws.getCell('C2').value, ws.getCell('D2').value]).toEqual(['Kateqoriyalar', 'Aktiv', 'Hamısı', 'Aktiv'])
    expect(ws.getCell('A4').value).toBe('Premium istifadəçiləri')
    expect(ws.getCell('B4').value).toBe(104_866)
    expect(ws.getCell('C4').value).toBeNull()
    expect(ws.getCell('E4').value).toBe(135_909)
    expect(ws.getCell('A11').value).toBe('Premium + İmtahan aktiv')
  })
})

describe('"Premium + İmtahan aktiv" is an Aktiv value (user, 13.12.2026)', () => {
  it('fills the Aktiv column; its Hamısı cell is closed; an older Set in Hamısı is read as Aktiv', () => {
    expect(hasLogColumn('PREMIUM_EXAM_ACTIVE', 'ACTIVE')).toBe(true)
    expect(hasLogColumn('PREMIUM_EXAM_ACTIVE', 'ALL')).toBe(false)
    expect(hasLogColumn('CHANCE', 'ACTIVE')).toBe(false)
    const old = { datasetId: 'demo', category: 'PREMIUM_EXAM_ACTIVE', column: 'ALL', date: '2026-12-03', value: 7, filters: '', savedAt: '2026-12-03T10:00:00Z' }
    const row = buildLogMatrix([old], '2026-12-03').rows.find((r) => r.category === 'PREMIUM_EXAM_ACTIVE')
    expect(row.days[0].ACTIVE?.value).toBe(7)
    expect(row.days[0].ALL).toBeNull()
  })
})
