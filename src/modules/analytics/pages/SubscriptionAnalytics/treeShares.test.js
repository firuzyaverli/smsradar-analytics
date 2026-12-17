import { render } from '@testing-library/react'
import { Layers } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { lifecycleTextsOf } from '../../registry/lifecycleMetrics'
import { TreeCard } from './TreeCard'

const part = (id, count) => ({ id, label: id, note: '', count })
const shares = (counts, total) => {
  const { container } = render(
    <TreeCard head={{ icon: Layers, tone: 'blue', label: 'x', count: total }} heading="h" leaves={counts.map((n, i) => part('p' + i, n))} canDrill={false} />,
  )
  return [...container.querySelectorAll('[data-total-part]')].map((li) => li.querySelector('[data-value]').nextElementSibling.textContent)
}

describe('tree shares (17.12.2026)', () => {
  it('parts of the whole show the same figures as the donut and sum to 100,0%', () => {
    expect(shares([3354, 438, 2018], 5810)).toEqual(['57,7%', '7,6%', '34,7%'])
  })
  it('parts that are not the whole stay plain shares', () => {
    expect(shares([1, 1], 3)).toEqual(['33,3%', '33,3%'])
  })
})

describe('Heç vaxt aktiv olmayıb (BUG-11, 17.12.2026)', () => {
  it('Avtomobillər: deleted vehicles are not counted, so the text does not mention them', () => {
    expect(lifecycleTextsOf('VEHICLES').historyTexts.neverActive.description).not.toContain('və ya silinib')
    expect(lifecycleTextsOf('LICENSES').historyTexts.neverActive).toBeUndefined() // keeps the common text: its deleted ones are counted
  })
})
