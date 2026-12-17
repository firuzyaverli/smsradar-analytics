import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { Modal } from '.'

function Nested() {
  const [outer, setOuter] = useState(true)
  const [inner, setInner] = useState(true)
  return (
    <>
      {outer && (
        <Modal title="Drawer" placement="right" onClose={() => setOuter(false)}>
          drawer
        </Modal>
      )}
      {inner && (
        <Modal title="Info" onClose={() => setInner(false)}>
          info
        </Modal>
      )}
    </>
  )
}

describe('Modal — Escape (bug 11)', () => {
  it('closes the top modal even when the focus left it; the next Escape closes the one below', () => {
    render(<Nested />)
    expect(screen.getAllByRole('dialog')).toHaveLength(2)
    document.body.focus() // the focus is outside every modal
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Info' })).toBeNull()
    expect(screen.getByRole('dialog', { name: 'Drawer' })).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a modal that cannot be closed (busy) stays open', () => {
    let closed = false
    render(
      <Modal title="Busy" closable={false} onClose={() => (closed = true)}>
        busy
      </Modal>,
    )
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(closed).toBe(false)
  })
})
