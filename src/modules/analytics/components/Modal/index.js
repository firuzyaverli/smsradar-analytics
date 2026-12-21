import { X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import { createPortal } from 'react-dom'

/** Open modals, the top one last: Escape closes only the top one (a drawer's Info, then the drawer). */
const openModals = []

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Accessible modal (spec §13): portal to <body>, overlay/content on the modal z-index tokens
 * (above sticky table headers, sidebar and app header), focus moved in, trapped, and restored.
 * Drawer (placement="right"): size "xl" is a wide drawer for tables, any other size the narrow one.
 */
export function Modal({ title, onClose, closable = true, footer, children, size = 'lg', placement = 'center' }) {
  const drawer = placement === 'right'
  const titleId = useId()
  const dialogRef = useRef(null)
  const closeRef = useRef(onClose)
  const closableRef = useRef(closable)
  useEffect(() => {
    closeRef.current = onClose
    closableRef.current = closable
  })

  // Escape anywhere on the page closes the top modal — also when the focus left it (bug 11).
  useEffect(() => {
    const me = {}
    openModals.push(me)
    const onDocKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || openModals.at(-1) !== me) return
      e.preventDefault()
      if (closableRef.current) closeRef.current()
    }
    document.addEventListener('keydown', onDocKey)
    return () => {
      document.removeEventListener('keydown', onDocKey)
      openModals.splice(openModals.indexOf(me), 1)
    }
  }, [])

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const dialog = dialogRef.current
    const first = dialog?.querySelector(FOCUSABLE)
    ;(first ?? dialog)?.focus()
    // The scrollbar disappears with the scroll lock: its width stays reserved, or the page behind
    // would get wider and its filters would move (user, 21.12.2026).
    const { overflow, paddingRight } = document.body.style
    const page = document.documentElement.clientWidth
    const scrollbar = page > 0 ? window.innerWidth - page : 0
    document.body.style.overflow = 'hidden'
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`
    return () => {
      document.body.style.overflow = overflow
      document.body.style.paddingRight = paddingRight
      opener?.focus()
    }
  }, [])

  const onKeyDown = (e) => {
    if (e.key !== 'Tab' || !dialogRef.current) return
    const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)]
    if (items.length === 0) {
      e.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last?.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first?.focus()
    }
  }

  return createPortal(
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-black/40"
        style={{ zIndex: drawer ? 'var(--z-drawer-overlay)' : 'var(--z-modal-overlay)' }}
        onClick={() => closable && onClose()}
      />
      <div
        className={
          drawer
            ? 'pointer-events-none fixed inset-0 flex justify-end'
            : 'pointer-events-none fixed inset-0 flex items-start justify-center overflow-y-auto p-4 sm:items-center'
        }
        style={{ zIndex: drawer ? 'var(--z-drawer)' : 'var(--z-modal)' }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          onKeyDown={onKeyDown}
          className={
            drawer
              ? `pointer-events-auto flex h-dvh w-full flex-col border-l border-border bg-card shadow-xl outline-none ${size === 'xl' ? 'max-w-6xl' : 'max-w-lg'}`
              : `pointer-events-auto flex max-h-[calc(100dvh-2rem)] w-full flex-col rounded-[var(--radius-card)] bg-card shadow-xl outline-none ${size === 'lg' ? 'max-w-3xl' : 'max-w-lg'}`
          }
        >
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <h2 id={titleId} className="text-section-title text-text-primary">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              disabled={!closable}
              aria-label="Bağla"
              className="inline-flex size-8 items-center justify-center rounded-[var(--radius-control)] text-text-secondary hover:bg-neutral-bg disabled:opacity-40"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">{footer}</footer>}
        </div>
      </div>
    </>,
    document.body,
  )
}
