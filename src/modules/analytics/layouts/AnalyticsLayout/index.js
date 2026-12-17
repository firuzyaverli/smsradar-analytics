import { BarChart3, Menu, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { LoadingGate } from '../../components'
import { useDayRollover } from '../../hooks/useDayRollover'
import { useScrollPosition } from '../../hooks/useScrollPosition'
import { useAuth } from '../../permissions'
import { preloadPages } from '../../routes/lazyPages'
import { AnalyticsSidebar } from '../AnalyticsSidebar'

const COLLAPSE_KEY = 'smsradar-analytics:ui:sidebarCollapsed'

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Standalone admin layout (approved: no existing admin to embed into).
 * Desktop ≥1024: 240px sidebar (user-collapsible to 64px); tablet 768–1023: 64px rail;
 * mobile <768: hamburger drawer.
 */
export function AnalyticsLayout() {
  const { permissions } = useAuth()
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const drawerRef = useRef(null)
  const menuButtonRef = useRef(null)
  const { pathname } = useLocation()
  useScrollPosition()
  // a new day in Baku → reload onto it (no page stays on yesterday)
  useDayRollover()

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1')
      } catch {
        // UI preference only
      }
      return !c
    })
  }, [])

  // After the first screen is SHOWN: fetch the other allowed sections so tab switches render at once.
  // Not earlier (13.12.2026): loading and evaluating those chunks while the first page builds its
  // data delayed the first page itself.
  const preloaded = useRef(false)
  const onPageReady = useCallback(() => {
    if (preloaded.current) return
    preloaded.current = true
    setTimeout(() => preloadPages((p) => permissions.has(p)), 300)
  }, [permissions])

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false)
    menuButtonRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!drawerOpen) return
    drawerRef.current?.querySelector('a, button')?.focus()
    const onKey = (e) => e.key === 'Escape' && closeDrawer()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawerOpen, closeDrawer])

  return (
    <div className="min-h-full">
      <header
        className="fixed inset-x-0 top-0 flex h-[var(--layout-header)] items-center gap-3 border-b border-border bg-card px-4 md:px-6"
        style={{ zIndex: 'var(--z-header)' }}
      >
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            ref={menuButtonRef}
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-[var(--radius-control)] text-text-secondary hover:bg-neutral-bg md:hidden"
            aria-label="Menyunu aç"
            aria-expanded={drawerOpen}
            aria-controls="analytics-drawer"
            onClick={() => setDrawerOpen(true)}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <span className="flex min-w-0 items-center gap-2 text-section-title text-text-primary">
            <BarChart3 size={20} className="shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">
              <span className="hidden sm:inline">SMSRadar </span>Analytics
            </span>
          </span>
        </div>
      </header>

      <aside
        className={`fixed bottom-0 left-0 top-[var(--layout-header)] hidden border-r border-border md:block md:w-[var(--layout-sidebar-collapsed)] ${
          collapsed ? 'lg:w-[var(--layout-sidebar-collapsed)]' : 'lg:w-[var(--layout-sidebar)]'
        }`}
        style={{ zIndex: 'var(--z-sidebar)' }}
      >
        {/* Tablet always shows the rail; desktop follows the user preference. */}
        <div className="h-full lg:hidden">
          <AnalyticsSidebar collapsed />
        </div>
        <div className="hidden h-full lg:block">
          <AnalyticsSidebar collapsed={collapsed} onToggleCollapsed={toggleCollapsed} />
        </div>
      </aside>

      {drawerOpen && (
        <div className="md:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            style={{ zIndex: 'var(--z-drawer-overlay)' }}
            onClick={closeDrawer}
            aria-hidden="true"
          />
          <div
            id="analytics-drawer"
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Naviqasiya"
            className="fixed inset-y-0 left-0 flex w-[var(--layout-sidebar)] flex-col bg-sidebar shadow-lg"
            style={{ zIndex: 'var(--z-drawer)' }}
          >
            <div className="flex h-[var(--layout-header)] items-center justify-between border-b border-border px-4">
              <span className="text-section-title">Menyu</span>
              <button
                type="button"
                onClick={closeDrawer}
                aria-label="Menyunu bağla"
                className="inline-flex size-10 items-center justify-center rounded-[var(--radius-control)] text-text-secondary hover:bg-neutral-bg"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <AnalyticsSidebar collapsed={false} variant="drawer" onNavigate={() => setDrawerOpen(false)} />
          </div>
        </div>
      )}

      <main
        className={`pt-[var(--layout-header)] md:ml-[var(--layout-sidebar-collapsed)] ${
          collapsed ? 'lg:ml-[var(--layout-sidebar-collapsed)]' : 'lg:ml-[var(--layout-sidebar)]'
        }`}
      >
        <div className="flex flex-col gap-[var(--layout-gap)] p-4 md:p-[var(--layout-content-padding)]">
          {/* Section open / switch: one page loader until every load of the new page is done. */}
          <LoadingGate gateKey={pathname} onReady={onPageReady} className="flex flex-col gap-[var(--layout-gap)]">
            <Outlet />
          </LoadingGate>
        </div>
      </main>
    </div>
  )
}
