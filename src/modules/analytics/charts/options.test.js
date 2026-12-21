import { describe, expect, it } from 'vitest'
import { donutOptions } from './options'

describe('donut (BUG-10, 17.12.2026)', () => {
  it('labels have one decimal, each its own rounded share', () => {
    const { formatter } = donutOptions({ labels: ['a', 'b', 'c'], values: [3354, 438, 2018], colors: [] }).dataLabels
    expect([57.7, 7.5, 34.7].map((pct, seriesIndex) => formatter(pct, { seriesIndex }))).toEqual(['57,7%', '7,5%', '34,7%'])
  })
})
