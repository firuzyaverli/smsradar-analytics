import { describe, expect, it } from 'vitest'
import {
  commitImport,
  findImportConflicts,
  listImports,
  openAnalyticsDb,
  readDailyMetrics,
  readDatasetBounds,
  validateImportRows,
} from './db'

let n = 0
const freshDb = () => openAnalyticsDb(`test-db-${++n}-${Math.random()}`)
const NOW = new Date('2026-11-30T08:00:00Z')

describe('IndexedDB persistence of IMPORTED', () => {
  it('empty dataset has no bounds', async () => {
    expect(await readDatasetBounds(await freshDb(), 'imported')).toBeNull()
  })

  it('writes validated rows and stores neutral metadata without any file name', async () => {
    const db = await freshDb()
    const { metadata, errors } = await commitImport(
      db,
      [
        { date: '2026-11-01', metricKey: 'vehicles_active', value: 1209122 },
        { date: '2026-11-01', metricKey: 'accident_history_total', value: 0 },
      ],
      'keep',
      NOW,
    )
    expect(errors).toEqual([])
    expect(metadata).toEqual({
      importId: 'IMPORT-20261130-000001',
      importedAt: NOW.toISOString(),
      datasetId: 'imported',
      fileType: 'xlsx',
      importedMetricCount: 2,
      replacedMetricCount: 0,
      skippedMetricCount: 0,
      errorCount: 0,
      importStatus: 'SUCCESS',
    })
    const stored = JSON.stringify([await listImports(db), await readDailyMetrics(db, 'imported', '2026-11-01', '2026-11-30')])
    expect(stored).not.toMatch(/fileName|\.xlsx/i)
    const rows = await readDailyMetrics(db, 'imported', '2026-11-01', '2026-11-01')
    expect(rows.find((r) => r.metricKey === 'accident_history_total')?.value).toBe(0)
    expect(rows.every((r) => r.source === 'EXCEL_IMPORT' && r.service !== undefined)).toBe(true)
  })

  it('rejects the whole import when any row is invalid — nothing is written', async () => {
    const db = await freshDb()
    const { metadata, errors } = await commitImport(
      db,
      [
        { date: '2026-11-01', metricKey: 'vehicles_active', value: 10 },
        { date: '2026-11-02', metricKey: 'vehicles_active', value: -1 },
        { date: '2026-11-03', metricKey: 'vehicles_active', value: 1.5 },
        { date: '2026-11-31', metricKey: 'vehicles_active', value: 1 },
        { date: '2026-11-04', metricKey: 'unknown_metric', value: 1 },
        { date: '2026-11-04', metricKey: 'vehicles_inactive', value: 1 },
      ],
      'replace',
      NOW,
    )
    expect(metadata.importStatus).toBe('FAILED')
    expect(errors.map((e) => e.reason)).toEqual([
      'INVALID_VALUE',
      'INVALID_VALUE',
      'INVALID_DATE',
      'UNKNOWN_METRIC',
      'METRIC_NOT_IMPORTABLE',
    ])
    expect(await readDailyMetrics(db, 'imported', '2026-11-01', '2026-11-30')).toEqual([])
    expect(await listImports(db)).toEqual([])
  })

  it('conflicts: keep (default) skips, replace overwrites; blank never deletes a number', async () => {
    const db = await freshDb()
    await commitImport(db, [{ date: '2026-11-01', metricKey: 'premium_total', value: 100 }], 'keep', NOW)

    const kept = await commitImport(db, [{ date: '2026-11-01', metricKey: 'premium_total', value: 200 }], 'keep', NOW)
    expect(kept.metadata).toMatchObject({ importedMetricCount: 0, skippedMetricCount: 1, importStatus: 'PARTIAL' })
    expect((await readDailyMetrics(db, 'imported', '2026-11-01', '2026-11-01'))[0]?.value).toBe(100)

    const blank = await commitImport(db, [{ date: '2026-11-01', metricKey: 'premium_total', value: null }], 'replace', NOW)
    expect(blank.metadata.skippedMetricCount).toBe(1)
    expect((await readDailyMetrics(db, 'imported', '2026-11-01', '2026-11-01'))[0]?.value).toBe(100)

    const replaced = await commitImport(db, [{ date: '2026-11-01', metricKey: 'premium_total', value: 300 }], 'replace', NOW)
    expect(replaced.metadata).toMatchObject({ replacedMetricCount: 1, importId: 'IMPORT-20261130-000004' })
    expect((await readDailyMetrics(db, 'imported', '2026-11-01', '2026-11-01'))[0]?.value).toBe(300)
  })

  it('merges every import into one dataset and computes bounds from non-null values', async () => {
    const db = await freshDb()
    await commitImport(db, [{ date: '2026-11-05', metricKey: 'exam_total', value: 5 }], 'keep', NOW)
    await commitImport(db, [{ date: '2026-11-01', metricKey: 'exam_total', value: 1 }], 'keep', NOW)
    expect(await readDatasetBounds(db, 'imported')).toEqual({ first: '2026-11-01', last: '2026-11-05' })
  })

  it('flags duplicate rows in one file', () => {
    expect(
      validateImportRows([
        { date: '2026-11-01', metricKey: 'exam_total', value: 1 },
        { date: '2026-11-01', metricKey: 'exam_total', value: 2 },
      ]),
    ).toEqual([{ index: 1, reason: 'DUPLICATE_ROW' }])
  })
})

describe('import conflicts (spec §11: keep by default, replace, apply to all)', () => {
  const key = (date, metricKey) => `${date}|${metricKey}`
  const seed = async (db) =>
    commitImport(
      db,
      [
        { date: '2026-11-01', metricKey: 'premium_total', value: 100 },
        { date: '2026-11-02', metricKey: 'premium_total', value: 200 },
        { date: '2026-11-03', metricKey: 'premium_total', value: 300 },
      ],
      'keep',
      NOW,
    )
  const incoming = [
    { date: '2026-11-01', metricKey: 'premium_total', value: 111 },
    { date: '2026-11-02', metricKey: 'premium_total', value: 222 },
    { date: '2026-11-03', metricKey: 'premium_total', value: 300 },
    { date: '2026-11-04', metricKey: 'premium_total', value: 400 },
    { date: '2026-11-05', metricKey: 'premium_total', value: null },
  ]
  const values = async (db) =>
    Object.fromEntries((await readDailyMetrics(db, 'imported', '2026-11-01', '2026-11-30')).map((m) => [m.date, m.value]))

  it('preview: different values are conflicts, equal values are unchanged, blanks are ignored', async () => {
    const db = await openAnalyticsDb(`conf-${Math.random()}`)
    await seed(db)
    const report = await findImportConflicts(db, incoming)
    expect(report.conflicts.map((c) => [c.date, c.existing, c.incoming, c.locked])).toEqual([
      ['2026-11-01', 100, 111, false],
      ['2026-11-02', 200, 222, false],
    ])
    expect(report).toMatchObject({ unchanged: 1, fresh: 1 })
  })

  it('per-key choices override the default policy', async () => {
    const db = await openAnalyticsDb(`conf-${Math.random()}`)
    await seed(db)
    const { metadata } = await commitImport(db, incoming, { policy: 'keep', overrides: new Map([[key('2026-11-02', 'premium_total'), 'replace']]) }, NOW)
    expect(await values(db)).toEqual({ '2026-11-01': 100, '2026-11-02': 222, '2026-11-03': 300, '2026-11-04': 400 })
    expect(metadata).toMatchObject({ importedMetricCount: 1, replacedMetricCount: 1, importStatus: 'PARTIAL' })
  })

  it('"apply to all: replace" replaces every conflict; equal values are not counted as replaced', async () => {
    const db = await openAnalyticsDb(`conf-${Math.random()}`)
    await seed(db)
    const { metadata } = await commitImport(db, incoming, { policy: 'replace' }, NOW)
    expect(await values(db)).toEqual({ '2026-11-01': 111, '2026-11-02': 222, '2026-11-03': 300, '2026-11-04': 400 })
    expect(metadata).toMatchObject({ importedMetricCount: 1, replacedMetricCount: 2, importStatus: 'SUCCESS' })
  })

  it('a value from another source (backend snapshot) is never overwritten', async () => {
    const db = await openAnalyticsDb(`conf-${Math.random()}`)
    await db.put('dailyMetrics', {
      datasetId: 'imported',
      date: '2026-11-01',
      metricKey: 'premium_total',
      service: 'PREMIUM',
      value: 500,
      source: 'BACKEND_SNAPSHOT',
      updatedAt: '2026-11-30T00:00:00Z',
    })
    expect((await findImportConflicts(db, incoming.slice(0, 1))).conflicts[0]?.locked).toBe(true)
    await commitImport(db, incoming.slice(0, 1), { policy: 'replace' }, NOW)
    expect((await values(db))['2026-11-01']).toBe(500)
  })
})
