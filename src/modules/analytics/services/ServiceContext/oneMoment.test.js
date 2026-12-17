import { act, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { AnalyticsServiceProvider, ClockProvider, useAnalyticsService } from '.'

describe('one base, one moment for the whole app (user, 10.12.2026)', () => {
  it('every page gets the same service (= the same minute) until the minute changes; then all move together', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    let now = new Date('2026-12-03T08:00:10Z')
    const seen = []
    const Page = () => {
      seen.push(useAnalyticsService())
      return null
    }
    render(
      <ClockProvider now={() => now}>
        <AnalyticsServiceProvider>
          <Page />
          <Page />
        </AnalyticsServiceProvider>
      </ClockProvider>,
    )
    const first = seen.at(-1)
    expect(seen.every((s) => s === first)).toBe(true) // two pages, one service
    expect(first.isLive).toBe(true)
    now = new Date('2026-12-03T08:00:50Z') // same minute → nothing moves
    await act(async () => vi.advanceTimersByTime(5_000))
    expect(seen.at(-1)).toBe(first)
    now = new Date('2026-12-03T08:01:05Z') // a new minute → one new service for every page
    await act(async () => vi.advanceTimersByTime(5_000))
    const second = seen.at(-1)
    expect(second).not.toBe(first)
    expect(seen.at(-2)).toBe(second)
    vi.useRealTimers()
  })
})
