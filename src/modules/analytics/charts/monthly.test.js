import { describe, expect, it } from 'vitest'
import { monthAxisLabels } from './monthly'

describe('monthAxisLabels', () => {
  it('one year → month names only (none hidden as overlapping)', () => {
    const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)
    expect(monthAxisLabels(months)).toEqual(['Yan', 'Fev', 'Mar', 'Apr', 'May', 'İyn', 'İyl', 'Avq', 'Sen', 'Okt', 'Noy', 'Dek'])
  })

  it('several years → the year on the first month and on each January', () => {
    expect(monthAxisLabels(['2025-11', '2025-12', '2026-01', '2026-02'])).toEqual(["Noy '25", 'Dek', "Yan '26", 'Fev'])
  })
})
