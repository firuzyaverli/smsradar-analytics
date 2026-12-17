import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DateRangeFilter } from '.'

describe('DateRangeFilter — an invalid date (bug 12)', () => {
  it('says why under the whole filter and which range the results still show; nothing changes', () => {
    const onChange = vi.fn()
    render(<DateRangeFilter dataset="demo" selected={{ from: '2026-11-20', to: '2026-11-25' }} preset={null} actualToday="2026-12-03" onChange={onChange} />)
    const to = screen.getByLabelText('Son tarix')
    fireEvent.change(to, { target: { value: '10.11.2026' } })
    fireEvent.blur(to)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Başlanğıc tarix (20.11.2026) son tarixdən (10.11.2026) sonra ola bilməz')
    expect(alert).toHaveTextContent('Nəticələr dəyişməyib — hələ 20.11.2026 – 25.11.2026 intervalına aiddir.')
    expect(alert.className).not.toMatch(/whitespace-nowrap|absolute/)
    // never widens the filter: the refresh button next to it stays in place (user, 14.12.2026)
    expect(alert.className).toMatch(/\bw-0\b.*\bmin-w-full\b/)
    expect(onChange).not.toHaveBeenCalled()
    // fixing the field applies the pair and removes the message
    fireEvent.change(to, { target: { value: '22.11.2026' } })
    fireEvent.blur(to)
    expect(onChange).toHaveBeenCalledWith({ from: '2026-11-20', to: '2026-11-22' })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a preset after an invalid date rewrites both fields and removes the error', () => {
    const onChange = vi.fn()
    const props = { dataset: 'demo', preset: null, actualToday: '2026-12-10', onChange }
    const { rerender } = render(<DateRangeFilter {...props} selected={{ from: '2026-11-20', to: undefined }} />)
    const to = screen.getByLabelText('Son tarix')
    fireEvent.change(to, { target: { value: '10.11.2026' } })
    fireEvent.blur(to)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Tarix seçimi'), { target: { value: 'currentMonth' } })
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ from: '2026-12-01' }))
    rerender(<DateRangeFilter {...props} selected={{ from: '2026-12-01', to: '2026-12-10' }} />)
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByLabelText('Başlanğıc tarix')).toHaveValue('01.12.2026')
    expect(screen.getByLabelText('Son tarix')).toHaveValue('10.12.2026')
    expect(screen.getByLabelText('Son tarix')).not.toHaveAttribute('aria-invalid')
  })

  it('the same day in both fields is a valid range (bug 5)', () => {
    const onChange = vi.fn()
    render(<DateRangeFilter dataset="demo" selected={{ from: '2026-11-20', to: '2026-11-25' }} preset={null} actualToday="2026-12-03" onChange={onChange} />)
    const to = screen.getByLabelText('Son tarix')
    fireEvent.change(to, { target: { value: '20.11.2026' } })
    fireEvent.keyDown(to, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith({ from: '2026-11-20', to: '2026-11-20' })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('DateRangeFilter — the pair is checked after either date changes (user, 14.12.2026)', () => {
  it('01.01–31.12.2020 → start 01.12.2026, end 03.12.2026 (today): applies 01.12–03.12.2026, never 2020 – 2026', () => {
    const onChange = vi.fn()
    const props = { dataset: 'demo', preset: null, actualToday: '2026-12-14', onChange }
    render(<DateRangeFilter {...props} selected={{ from: '2020-01-01', to: '2020-12-31' }} />)
    const from = screen.getByLabelText('Başlanğıc tarix')
    const to = screen.getByLabelText('Son tarix')
    fireEvent.change(from, { target: { value: '01.12.2026' } })
    fireEvent.blur(from)
    // out of order with the old end: kept in the field, nothing applied, the error says so
    expect(from).toHaveValue('01.12.2026')
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('son tarixdən (31.12.2020) sonra ola bilməz')
    fireEvent.change(to, { target: { value: '03.12.2026' } })
    fireEvent.blur(to)
    // the end puts the pair in order: BOTH dates are applied at once
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-03' })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('no date after today: the field says so and nothing is applied', () => {
    const onChange = vi.fn()
    render(<DateRangeFilter dataset="demo" preset={null} actualToday="2026-12-14" onChange={onChange} selected={{ from: '2026-12-01', to: '2026-12-10' }} />)
    const to = screen.getByLabelText('Son tarix')
    fireEvent.change(to, { target: { value: '31.12.2026' } })
    fireEvent.blur(to)
    expect(screen.getByRole('alert')).toHaveTextContent('-dən sonra ola bilməz')
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('DateRangeFilter in a toolbar — the filters next to it never move (BUG-05/06, 17.12.2026)', () => {
  it('gives the error to the parent, keeps the place of "Sıfırla" and shows it and × for a wrong date', () => {
    const onChange = vi.fn()
    const onError = vi.fn()
    const { container } = render(<DateRangeFilter dataset="demo" selected={{}} preset={null} actualToday="2026-12-17" onChange={onChange} onError={onError} />)
    expect(screen.queryByRole('button', { name: 'Tarixləri sıfırla' })).toBeNull()
    expect(container.querySelector('[aria-label="Tarixləri sıfırla"]')).not.toBeNull() // hidden, its place kept
    const from = screen.getByLabelText('Başlanğıc tarix')
    fireEvent.change(from, { target: { value: '31.02.2026' } })
    fireEvent.blur(from)
    expect(onError).toHaveBeenLastCalledWith(expect.stringContaining('Belə tarix yoxdur'))
    expect(container.querySelector('[data-range-error]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Başlanğıc tarix — təmizlə' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tarixləri sıfırla' }))
    expect(screen.getByLabelText('Başlanğıc tarix')).toHaveValue('')
    expect(onError).toHaveBeenLastCalledWith(null)
    expect(onChange).not.toHaveBeenCalled() // nothing was applied, so nothing to clear
  })
})
