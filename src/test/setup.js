import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { cleanup, configure } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, vi } from 'vitest'

/**
 * The DEMO dataset runs up to "today" (DEMO_REFERENCE_DATE, read once when the module loads).
 * Tests pin today to 03.12.2026 so the dataset — and every number asserted — stays fixed.
 * The clock is faked only while that module loads (a fake Date would slow the dataset build a lot).
 */
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-12-03T08:00:00Z'))
await import('@/modules/analytics/utils/datePresets')
vi.useRealTimers()

// Full pages render many cards/charts; jsdom under a parallel suite (cold dataset build) needs well over 1 s.
configure({ asyncUtilTimeout: 15_000 })

/**
 * ApexCharts measures real SVG layout, which jsdom does not provide. Tests replace it with a
 * stub exposing what was passed (type, series names, point count) — chart data is asserted via
 * the table view and these attributes.
 */
vi.mock('@/modules/analytics/charts/apexCore', () => ({
  default: (props) =>
    createElement('div', {
      'data-testid': 'apex-chart',
      'data-type': props.type,
      'data-series': JSON.stringify(
        props.series.map((s) => (typeof s === 'number' ? s : s.name)),
      ),
      'data-labels': JSON.stringify(props.options?.labels ?? []),
    }),
}))

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  localStorage.clear()
})
