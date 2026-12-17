import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { packBase, readStoredBase, storeBase, unpackBase } from './baseStore'
import { DEMO_CONFIG } from './config'
import { getDemoDataset } from './generator'

const LISTS = ['users', 'subscriptions', 'vehicleAdditions', 'subscriptionEvents', 'chargeLog', 'charges', 'autoReports', 'dailyMetrics', 'premiumExamChanges']
const full = getDemoDataset(DEMO_CONFIG)
// JSON text: every value and the order, without a deep comparison of hundreds of thousands of objects
const same = (a, b) => LISTS.filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))

describe('the stored demo base (17.12.2026)', () => {
  it('reads back exactly the generated base, live cut included', () => {
    const back = unpackBase(DEMO_CONFIG, structuredClone(packBase(full)))
    expect(same(full, back)).toEqual([])
    expect(back.generatedAt).toBe(full.generatedAt)
    expect(back.parts.changedByDay).toEqual(full.parts.changedByDay)
    const differing = full.parts.subStates.filter((s, i) => s.statusByDay.join() !== back.parts.subStates[i].statusByDay.join())
    expect(differing).toHaveLength(0)
  }, 30_000)

  it('is used only for the same day, data version and build', async () => {
    expect(await readStoredBase(DEMO_CONFIG, 'build-1')).toBeNull()
    await storeBase(DEMO_CONFIG, 'build-1', full)
    expect((await readStoredBase(DEMO_CONFIG, 'build-1'))?.charges).toHaveLength(full.charges.length)
    expect(await readStoredBase(DEMO_CONFIG, 'build-2')).toBeNull()
    expect(await readStoredBase({ ...DEMO_CONFIG, version: DEMO_CONFIG.version + 1 }, 'build-1')).toBeNull()
    expect(await readStoredBase({ ...DEMO_CONFIG, to: '2026-12-02' }, 'build-1')).toBeNull()
  }, 30_000)
})
