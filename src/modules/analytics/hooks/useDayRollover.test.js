import { renderHook } from '@testing-library/react'
import { createElement } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ClockProvider } from '../services/ServiceContext'
import { DEMO_REFERENCE_DATE } from '../utils/datePresets'
import { zonedTimeToUtc } from '../utils/dates'
import { useDayRollover } from './useDayRollover'

describe('useDayRollover: no page stays on yesterday (user, 10.12.2026)', () => {
  it('same Baku day (or an earlier test clock) → nothing; past midnight in Baku → reload onto the new day', () => {
    const reload = vi.fn()
    let now = zonedTimeToUtc(DEMO_REFERENCE_DATE, 23 * 3600 + 59 * 60) // 23:59
    const wrapper = ({ children }) => createElement(ClockProvider, { now: () => now }, children)
    renderHook(() => useDayRollover(reload, 60_000), { wrapper })
    expect(reload).not.toHaveBeenCalled()
    now = zonedTimeToUtc('2026-12-01', 3600) // an earlier day (tests' fixed clocks)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(reload).not.toHaveBeenCalled()
    now = zonedTimeToUtc(DEMO_REFERENCE_DATE, 24 * 3600 + 60) // 00:01 the next day
    document.dispatchEvent(new Event('visibilitychange'))
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
