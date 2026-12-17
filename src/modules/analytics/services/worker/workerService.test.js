import { describe, expect, it, vi } from 'vitest'
import { createLiveService, createWorkerClient } from './workerService'

const momentMs = Date.parse('2026-12-03T08:00:00Z')

function fakeWorker() {
  const w = { sent: [], terminate: vi.fn(), postMessage: (m) => w.sent.push(m) }
  return w
}

describe('demo service in a worker (the page never freezes while the base is built)', () => {
  it('sends base calls to the worker and keeps isLive and the Log / bounds methods local', async () => {
    const call = vi.fn(async () => 'from worker')
    const service = createLiveService({ getDb: () => Promise.reject(new Error('unused')), momentMs, call })
    expect(service.isLive).toBe(true)
    const q = { dataset: 'demo', from: '2026-12-01', to: '2026-12-02' }
    await expect(service.getDailyMetrics(q)).resolves.toBe('from worker')
    await expect(service.getLifecycleSummary(q)).resolves.toBe('from worker')
    await expect(service.getAutoReportSummary(q)).resolves.toBe('from worker')
    expect(call.mock.calls.map((c) => c.slice(0, 3))).toEqual([
      [momentMs, 'getDailyMetrics', [q]],
      [momentMs, 'getLifecycleSummary', [q]],
      [momentMs, 'getAutoReportSummary', [q]],
    ])
    await expect(service.getDatasetBounds('demo')).resolves.toMatchObject({ first: '2026-01-01' })
    await expect(service.listLogCells('demo')).rejects.toThrow('unused')
    expect(call).toHaveBeenCalledTimes(3)
  })

  it('matches each answer to its call; a failed call rejects only itself', async () => {
    const w = fakeWorker()
    const call = createWorkerClient(() => w)
    const a = call(momentMs, 'a', [1], () => 'local')
    const b = call(momentMs, 'b', [2], () => 'local')
    expect(w.sent.map((m) => [m.method, m.args])).toEqual([['a', [1]], ['b', [2]]])
    w.onmessage({ data: { id: w.sent[1].id, ok: false, message: 'boom' } })
    w.onmessage({ data: { id: w.sent[0].id, ok: true, value: 10 } })
    await expect(a).resolves.toBe(10)
    await expect(b).rejects.toThrow('boom')
  })

  it('a worker that cannot run → waiting and later calls run on the main thread', async () => {
    const w = fakeWorker()
    const create = vi.fn(() => w)
    const call = createWorkerClient(create)
    const waiting = call(momentMs, 'a', [], async () => 'local a')
    w.onerror({})
    await expect(waiting).resolves.toBe('local a')
    await expect(call(momentMs, 'b', [], async () => 'local b')).resolves.toBe('local b')
    expect(create).toHaveBeenCalledTimes(1)
    const blocked = createWorkerClient(() => {
      throw new Error('blocked by CSP')
    })
    await expect(blocked(momentMs, 'c', [], async () => 'local c')).resolves.toBe('local c')
  })

  it('the worker starts with the service, before any call (the base is built while the page code loads)', () => {
    const create = vi.fn(fakeWorker)
    createLiveService({ getDb: () => null, momentMs, call: createWorkerClient(create) })
    createLiveService({ getDb: () => null, momentMs, call: Object.assign(vi.fn(), {}) })
    expect(create).toHaveBeenCalledTimes(1)
  })
})
