import { createAnalyticsService } from '../analyticsService'

/**
 * Methods that do not read the DEMO base (Log, import, dataset bounds): they stay on the main thread,
 * so the Log never waits for the base to be built.
 */
const LOCAL_METHODS = new Set(['getDatasetBounds', 'listLogCells', 'saveLogCell', 'deleteLogCells', 'importDailyMetrics', 'previewImportConflicts'])

/**
 * Calls over one worker: { id, momentMs, method, args } → { id, ok, value | message }.
 * A worker that cannot run (blocked, its file missing) is dropped: the calls waiting on it and every
 * later one run on the main thread — slower, but the page still works.
 */
export function createWorkerClient(createWorker) {
  let worker = null
  let failed = false
  let nextId = 0
  const pending = new Map()

  const fail = () => {
    failed = true
    worker?.terminate()
    worker = null
    const waiting = [...pending.values()]
    pending.clear()
    for (const { resolve, runLocal } of waiting) resolve(runLocal())
  }
  const start = () => {
    worker = createWorker()
    worker.onmessage = ({ data }) => {
      const call = pending.get(data.id)
      if (!call) return
      pending.delete(data.id)
      if (data.ok) call.resolve(data.value)
      else call.reject(new Error(data.message))
    }
    worker.onerror = fail
  }

  /** Starts the worker (once); it begins to build the base by itself. */
  const warmUp = () => {
    if (failed || worker) return
    try {
      start()
    } catch {
      failed = true
    }
  }
  const call = (momentMs, method, args, runLocal) => {
    warmUp()
    if (failed) return runLocal()
    return new Promise((resolve, reject) => {
      const id = ++nextId
      pending.set(id, { resolve, reject, runLocal })
      worker.postMessage({ id, momentMs, method, args })
    })
  }
  return Object.assign(call, { warmUp })
}

/** One worker — one demo base — for the whole app; started with the app, before the page's code is there. */
const callDemoWorker = createWorkerClient(() => new Worker(new URL('./demo.worker.js', import.meta.url)))

/**
 * The live service as of `momentMs` with the same methods as createAnalyticsService; the ones that
 * compute from the DEMO base run in the worker. Without Worker support (tests) it is the plain service.
 */
export function createLiveService({ getDb, momentMs, call = typeof Worker === 'undefined' ? null : callDemoWorker }) {
  // cheap: the base is built by the first method that reads it, not here
  const local = createAnalyticsService({ getDb, now: () => new Date(momentMs), live: true })
  if (!call) return local
  call.warmUp?.()
  return Object.fromEntries(
    Object.entries(local).map(([name, value]) =>
      typeof value !== 'function' || LOCAL_METHODS.has(name) ? [name, value] : [name, (...args) => call(momentMs, name, args, () => value(...args))],
    ),
  )
}
