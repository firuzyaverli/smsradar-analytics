import { readStoredBase, storeBase } from '../../mock/baseStore'
import { DEMO_CONFIG } from '../../mock/config'
import { getDemoDataset, setStoredBase } from '../../mock/generator'
import { lazyDb } from '../../storage/lazyDb'
import { createAnalyticsService } from '../analyticsService'

/**
 * The DEMO service off the main thread (17.12.2026): building the demo base takes seconds, and on the
 * main thread the page froze for that long at every open. Protocol: workerService.js.
 * One base per worker; the service is the same as on the main thread, as of `momentMs`.
 */
const getDb = lazyDb()
let moment = null
let service = null

/** The build's hash: a changed generator never reads a base stored by the old one. */
const BUILD = typeof __webpack_hash__ === 'undefined' ? null : __webpack_hash__
/** Storing waits this long after the base is built: the page's first calls go first. */
const STORE_DELAY_MS = 2000

// The base is prepared at once, not at the first call: the page's own code is still loading meanwhile.
const ready = (async () => {
  const stored = BUILD && (await readStoredBase(DEMO_CONFIG, BUILD))
  if (stored) {
    setStoredBase(DEMO_CONFIG, stored)
    return
  }
  const full = getDemoDataset(DEMO_CONFIG)
  if (BUILD) setTimeout(() => storeBase(DEMO_CONFIG, BUILD, full), STORE_DELAY_MS)
})()

self.onmessage = async ({ data: { id, momentMs, method, args } }) => {
  try {
    await ready
    if (momentMs !== moment) {
      moment = momentMs
      service = createAnalyticsService({ getDb, now: () => new Date(momentMs), live: true })
    }
    self.postMessage({ id, ok: true, value: await service[method](...args) })
  } catch (error) {
    self.postMessage({ id, ok: false, message: String(error?.message ?? error) })
  }
}
