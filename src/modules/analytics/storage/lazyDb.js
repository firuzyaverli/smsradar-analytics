import { openAnalyticsDb } from './db'

/** Opening IndexedDB waits at most this long (another tab may block it) — then an error with retry. */
const DB_OPEN_TIMEOUT_MS = 10_000

/**
 * Opens IndexedDB on first use only (DEMO-only sessions never touch it). A blocked or failed open
 * is not cached — the next use (Yenidən cəhd et) tries again; never an endless loader (bug 10).
 */
export function lazyDb() {
  let db = null
  return () => {
    db ??= new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('IndexedDB açılmadı')), DB_OPEN_TIMEOUT_MS)
      openAnalyticsDb(undefined, { onClose: () => (db = null) }).then(
        (opened) => (clearTimeout(timer), resolve(opened)),
        (error) => (clearTimeout(timer), reject(error)),
      )
    }).catch((error) => {
      db = null
      throw error
    })
    return db
  }
}
