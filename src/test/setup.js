import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { cleanup, configure } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, vi } from 'vitest'

// Full pages render many cards/charts; jsdom under a parallel suite needs more than 1 s.
configure({ asyncUtilTimeout: 4000 })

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
