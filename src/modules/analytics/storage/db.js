import { openDB } from 'idb'
import { isOneOf, SERVICES } from '../registry/enums'
import { getMetric, isMetricAvailable } from '../registry/metrics'
import { calendarDateOf, isValidCalendarDate } from '../utils/dates'

/**
 * IndexedDB persistence of the IMPORTED dataset (spec §7, §8, §11).
 * - Only validated aggregate rows are written; nothing is written if any row is invalid.
 * - The original file name and binary are never stored.
 * - DEMO is never persisted (it is regenerated deterministically).
 */

export const DB_NAME = 'smsradar-analytics'
export const DB_VERSION = 3

/** v2 store of the first Log format (set name × filter rows) — replaced by `logCells` in v3. */
const LEGACY_LOG_STORE = 'userLogs'

/**
 * `onClose`: this connection was closed because another tab opens a newer version (`blocking`) —
 * the caller drops it and opens again on the next use, instead of keeping the other tab waiting.
 */
export function openAnalyticsDb(name = DB_NAME, { onClose } = {}) {
  return openDB(name, DB_VERSION, {
    blocking(_current, _next, event) {
      event.target.close()
      onClose?.()
    },
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        const metrics = db.createObjectStore('dailyMetrics', { keyPath: ['datasetId', 'date', 'metricKey', 'service'] })
        metrics.createIndex('byDatasetDate', ['datasetId', 'date'])
        db.createObjectStore('imports', { keyPath: 'importId' })
      }
      if (oldVersion < 3) {
        const raw = db
        if (raw.objectStoreNames.contains(LEGACY_LOG_STORE)) raw.deleteObjectStore(LEGACY_LOG_STORE)
        const cells = db.createObjectStore('logCells', { keyPath: ['datasetId', 'category', 'date', 'column'] })
        cells.createIndex('byDataset', 'datasetId')
      }
    },
  })
}

// ---- Log sheet (Set) -----------------------------------------------------------------------

/** Writes one cell; setting the same category + day + column again overwrites it. */
export async function saveLogCell(db, cell) {
  await db.put('logCells', cell)
}

export async function readLogCells(db, datasetId) {
  return db.getAllFromIndex('logCells', 'byDataset', datasetId)
}

/** Deletes the cells of a dataset that match every given field (e.g. one day, or one cell). */
export async function deleteLogCells(
  db,
  datasetId,
  match,
) {
  const tx = db.transaction('logCells', 'readwrite')
  for await (const cursor of tx.store.index('byDataset').iterate(datasetId)) {
    const v = cursor.value
    if ((!match.category || v.category === match.category) && (!match.date || v.date === match.date) && (!match.column || v.column === match.column)) {
      await cursor.delete()
    }
  }
  await tx.done
}

const keyOf = (m) => [
  m.datasetId,
  m.date,
  m.metricKey,
  m.service,
]

export async function readDailyMetrics(
  db,
  datasetId,
  from,
  to,
) {
  const range = IDBKeyRange.bound([datasetId, from], [datasetId, to])
  return db.getAllFromIndex('dailyMetrics', 'byDatasetDate', range)
}

/** First/last date with at least one non-null value; null when the dataset is empty. */
export async function readDatasetBounds(db, datasetId) {
  const range = IDBKeyRange.bound([datasetId, ''], [datasetId, '\uffff'])
  const index = db.transaction('dailyMetrics').store.index('byDatasetDate')
  let first = null
  let last = null
  for await (const cursor of index.iterate(range, 'next')) {
    if (cursor.value.value !== null) {
      first = cursor.value.date
      break
    }
  }
  for await (const cursor of db.transaction('dailyMetrics').store.index('byDatasetDate').iterate(range, 'prev')) {
    if (cursor.value.value !== null) {
      last = cursor.value.date
      break
    }
  }
  return first && last ? { first, last } : null
}

/** Pure validation; an import with any error is rejected as a whole. */
export function validateImportRows(rows) {
  const errors = []
  const seen = new Set()
  rows.forEach((r, index) => {
    if (!isValidCalendarDate(r.date)) errors.push({ index, reason: 'INVALID_DATE' })
    else if (!getMetric(r.metricKey)) errors.push({ index, reason: 'UNKNOWN_METRIC' })
    else if (!isMetricAvailable(r.metricKey, 'imported')) errors.push({ index, reason: 'METRIC_NOT_IMPORTABLE' })
    else if (r.value !== null && !(Number.isSafeInteger(r.value) && r.value >= 0)) errors.push({ index, reason: 'INVALID_VALUE' })
    else {
      const k = `${r.date}|${r.metricKey}`
      if (seen.has(k)) errors.push({ index, reason: 'DUPLICATE_ROW' })
      seen.add(k)
    }
  })
  return errors
}

/** Row key used for per-conflict choices. */
export const importRowKey = (r) => `${r.date}|${r.metricKey}`

/** Read-only preview: which incoming numbers would hit an existing, different number. */
export async function findImportConflicts(db, rows) {
  const store = db.transaction('dailyMetrics').store
  const conflicts = []
  let unchanged = 0
  let fresh = 0
  for (const r of rows) {
    if (r.value === null) continue
    const existing = await store.get(['imported', r.date, r.metricKey, serviceOf(r.metricKey)])
    if (!existing || existing.value === null) fresh++
    else if (existing.value === r.value) unchanged++
    else {
      conflicts.push({
        key: importRowKey(r),
        date: r.date,
        metricKey: r.metricKey,
        existing: existing.value,
        incoming: r.value,
        locked: existing.source !== 'EXCEL_IMPORT',
      })
    }
  }
  return { conflicts, unchanged, fresh }
}

function serviceOf(metricKey) {
  const service = getMetric(metricKey)?.service
  return service && isOneOf(SERVICES, service) ? service : ''
}

/**
 * Atomically merges rows into the single IMPORTED dataset.
 * - Blank (null) cells never delete or overwrite an existing number.
 * - Existing different number → per-key choice, otherwise the default policy (keep / replace).
 * - Values from another source (backend snapshot) are never overwritten automatically.
 * - Any validation error → nothing is written, status FAILED.
 * Status: PARTIAL when an incoming number was not applied (kept conflict or protected value).
 */
export async function commitImport(
  db,
  rows,
  resolution,
  now,
) {
  const { policy, overrides } = typeof resolution === 'string' ? { policy: resolution, overrides: undefined } : resolution
  const errors = validateImportRows(rows)
  const importedAt = now.toISOString()
  const base = { importedAt, datasetId: 'imported', fileType: 'xlsx' }

  if (errors.length > 0) {
    // Failed imports are not persisted (nothing is written without validation).
    const metadata = {
      ...base,
      importId: await nextImportId(db, now),
      importedMetricCount: 0,
      replacedMetricCount: 0,
      skippedMetricCount: rows.length,
      errorCount: errors.length,
      importStatus: 'FAILED',
    }
    return { metadata, errors }
  }

  const tx = db.transaction(['dailyMetrics', 'imports'], 'readwrite')
  const store = tx.objectStore('dailyMetrics')
  let imported = 0
  let replaced = 0
  let skipped = 0
  let notApplied = 0
  for (const r of rows) {
    if (r.value === null) {
      skipped++
      continue
    }
    const record = {
      datasetId: 'imported',
      date: r.date,
      metricKey: r.metricKey,
      service: serviceOf(r.metricKey),
      value: r.value,
      source: 'EXCEL_IMPORT',
      updatedAt: importedAt,
    }
    const existing = await store.get(keyOf(record))
    if (existing && existing.value !== null) {
      if (existing.value === r.value) {
        skipped++
        continue
      }
      const choice = existing.source !== 'EXCEL_IMPORT' ? 'keep' : (overrides?.get(importRowKey(r)) ?? policy)
      if (choice === 'keep') {
        skipped++
        notApplied++
        continue
      }
      replaced++
    } else {
      imported++
    }
    await store.put(record)
  }
  const importsStore = tx.objectStore('imports')
  const prefix = `IMPORT-${calendarDateOf(now).replaceAll('-', '')}-`
  const sameDay = await importsStore.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`))
  const metadata = {
    ...base,
    importId: `${prefix}${String(sameDay.length + 1).padStart(6, '0')}`,
    importedMetricCount: imported,
    replacedMetricCount: replaced,
    skippedMetricCount: skipped,
    errorCount: 0,
    importStatus: notApplied > 0 ? 'PARTIAL' : 'SUCCESS',
  }
  await importsStore.put(metadata)
  await tx.done
  return { metadata, errors }
}

/** Neutral import identifier: IMPORT-YYYYMMDD-NNNNNN (Asia/Baku date). */
export async function nextImportId(db, now) {
  const prefix = `IMPORT-${calendarDateOf(now).replaceAll('-', '')}-`
  const keys = await db.getAllKeys('imports', IDBKeyRange.bound(prefix, `${prefix}\uffff`))
  return `${prefix}${String(keys.length + 1).padStart(6, '0')}`
}

export async function listImports(db) {
  return db.getAll('imports')
}
