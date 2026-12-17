import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DataTable } from '.'

const props = {
  caption: 'Cədvəl',
  columns: [{ key: 'id', header: 'ID', render: (r) => r.id }],
  rowKey: (r) => r.id,
  sort: { by: 'id', order: 'asc' },
  onSort: () => {},
}

describe('DataTable — scroll position', () => {
  it('goes back to the top when the page/sort/filters change, stays when only the rows refresh', () => {
    const { rerender } = render(<DataTable {...props} rows={[{ id: 1 }]} scrollKey="page=1" />)
    const box = screen.getByTestId('detail-table')
    box.scrollTop = 1500
    rerender(<DataTable {...props} rows={[{ id: 1 }]} scrollKey="page=1" />)
    expect(box.scrollTop).toBe(1500)
    rerender(<DataTable {...props} rows={[{ id: 2 }]} scrollKey="page=36" />)
    expect(box.scrollTop).toBe(0)
  })
})
