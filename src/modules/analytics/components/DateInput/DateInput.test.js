import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { addMonths, monthGrid, parseDisplayDate, weekdayIndex } from '../../utils/calendar'
import { DateInput, maskDateInput } from './'

describe('DD.MM.YYYY parsing', () => {
  it.each([
    ['24.11.2026', '2026-11-24'],
    ['1.2.2026', '2026-02-01'],
    ['24/11/2026', '2026-11-24'],
    [' 24-11-2026 ', '2026-11-24'],
  ])('%s → %s', (input, iso) => expect(parseDisplayDate(input)).toBe(iso))

  it.each(['31.11.2026', '2026-11-24', '11/24/2026', '24.11.26', 'abc', ''])('rejects %s', (input) =>
    expect(parseDisplayDate(input)).toBeNull(),
  )
})

describe('typed digits get their dots (user, 12.12.2026)', () => {
  it.each([
    ['10122026', '10.12.2026'],
    ['1012', '10.12'],
    ['101', '10.1'],
    ['10', '10'],
    ['10.', '10.'],
    ['10.12.', '10.12.'],
    ['10.122026', '10.12.2026'],
    ['101220261', '10.12.2026'],
    ['1.2.2026', '1.2.2026'],
    ['2026-12-10', '2026-12-10'],
    ['', ''],
  ])('%j → %j', (input, out) => expect(maskDateInput(input)).toBe(out))
})

describe('calendar helpers', () => {
  it('Monday-first grid and month arithmetic', () => {
    expect(weekdayIndex('2026-11-30')).toBe(0) // Monday
    expect(monthGrid('2026-11-15')[0]).toBe('2026-10-26')
    expect(monthGrid('2026-11-15')).toHaveLength(42)
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28')
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15')
  })
})

function Harness({ onChange, max }) {
  const [value, setValue] = useState('2026-11-24')
  return (
    <DateInput
      label="Başlanğıc tarix"
      value={value}
      max={max}
      fallback="2026-11-30"
      onChange={(d) => {
        setValue(d)
        onChange(d)
      }}
    />
  )
}

describe('DateInput', () => {
  it('shows the value as DD.MM.YYYY regardless of browser locale', () => {
    render(<Harness onChange={() => {}} />)
    expect(screen.getByLabelText('Başlanğıc tarix')).toHaveValue('24.11.2026')
  })

  it('applies typed text on Enter', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} />)
    const input = screen.getByLabelText('Başlanğıc tarix')
    fireEvent.change(input, { target: { value: '20.11.2026' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('2026-11-20')
    expect(input).toHaveValue('20.11.2026')
  })

  it('does not apply invalid or out-of-range text and explains why', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} max="2026-11-30" />)
    const input = screen.getByLabelText('Başlanğıc tarix')
    fireEvent.change(input, { target: { value: '31.11.2026' } })
    fireEvent.blur(input)
    // the right shape, no such day: not a format error (user, 14.12.2026)
    expect(screen.getByRole('alert')).toHaveTextContent('Belə tarix yoxdur')
    fireEvent.change(input, { target: { value: '31.02.2026' } })
    fireEvent.blur(input)
    expect(screen.getByRole('alert')).toHaveTextContent('Belə tarix yoxdur')
    fireEvent.change(input, { target: { value: '2026.11' } })
    fireEvent.blur(input)
    expect(screen.getByRole('alert')).toHaveTextContent('GG.AA.İİİİ')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    fireEvent.change(input, { target: { value: '01.12.2026' } })
    fireEvent.blur(input)
    expect(screen.getByRole('alert')).toHaveTextContent('30.11.2026-dən sonra ola bilməz')
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input).toHaveValue('24.11.2026')
  })

  it('selects a day in the calendar with the keyboard and closes on Escape', () => {
    const onChange = vi.fn()
    render(<Harness onChange={onChange} max="2026-11-30" />)
    fireEvent.click(screen.getByRole('button', { name: 'Başlanğıc tarix — təqvimi aç' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Noyabr 2026')
    expect(screen.getByRole('button', { name: '24.11.2026' })).toHaveFocus()
    fireEvent.keyDown(dialog, { key: 'ArrowRight' })
    expect(screen.getByRole('button', { name: '25.11.2026' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: '25.11.2026' }))
    expect(onChange).toHaveBeenCalledWith('2026-11-25')
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Başlanğıc tarix — təqvimi aç' }))
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'PageDown' })
    expect(screen.getByRole('dialog')).toHaveTextContent('Dekabr 2026')
    fireEvent.click(screen.getByRole('button', { name: '25.12.2026' }))
    expect(onChange).toHaveBeenCalledTimes(1) // disabled (after max) → not selectable
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: 'Başlanğıc tarix — təqvimi aç' })).toHaveFocus()
  })
})

describe('DateInput — the error never widens the field (BUG-04, 17.12.2026)', () => {
  it('wraps to the width of the field and floats over nothing', () => {
    render(<Harness onChange={() => {}} max="2026-12-17" />)
    const input = screen.getByLabelText('Başlanğıc tarix')
    fireEvent.change(input, { target: { value: '31.12.2026' } })
    fireEvent.blur(input)
    expect(screen.getByRole('alert').className).toMatch(/\bw-0\b.*\bmin-w-full\b/)
    expect(screen.getByRole('alert').className).not.toMatch(/absolute|fixed/)
  })
})
