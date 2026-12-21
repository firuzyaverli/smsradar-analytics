import { ChevronsLeft, ChevronsRight } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { useAuth } from '../../permissions'
import { NAV_ITEMS } from '../../routes/navigation'

/** Sidebar: active item green, others neutral; items without permission are hidden (spec §3, §13). */
export function AnalyticsSidebar({ collapsed, onToggleCollapsed, onNavigate, variant = 'rail' }) {
  const { permissions } = useAuth()
  const [params] = useSearchParams()
  // Exactly this section's page, or a page that belongs to it (Hadisələr → Ümumi panel, Ödəniş
  // cəhdləri → Charge analitikası); an unknown sub-path (404) selects nothing (user, 14.12.2026).
  const { pathname } = useLocation()
  const current = pathname.replace(/\/+$/, '')
  const activeOf = (item) => current === item.path || (item.related ?? []).includes(current)
  // The dataset choice is global: keep it while navigating between sections.
  const dataset = params.get('dataset')
  const search = dataset === 'imported' ? '?dataset=imported' : ''
  // analytics.view gates the whole module navigation; view_details additionally gates detail sections.
  const items = permissions.has('analytics.view') ? NAV_ITEMS.filter((i) => permissions.has(i.permission)) : []
  const narrow = variant === 'rail' && collapsed

  return (
    <nav aria-label="Analitika bölmələri" className="flex h-full flex-col bg-sidebar">
      <ul className="flex flex-1 flex-col gap-1 p-3">
        {items.map((item) => {
          const { path, label, icon: Icon } = item
          const active = activeOf(item)
          return (
          <li key={path}>
            <Link
              to={{ pathname: path, search }}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              title={narrow ? label : undefined}
              aria-label={narrow ? label : undefined}
              className={
                [
                  // No colour transition: the active state must switch at once (a transition could
                  // freeze half-way while the next page renders and leave the label unreadable).
                  'flex h-10 items-center gap-3 rounded-[var(--radius-control)] px-3 text-body',
                  narrow ? 'justify-center px-0' : '',
                  active ? 'bg-primary text-white' : 'text-text-primary hover:bg-neutral-bg',
                ].join(' ')
              }
            >
              <Icon size={20} aria-hidden="true" className="shrink-0" />
              {!narrow && <span className="truncate">{label}</span>}
            </Link>
          </li>
          )
        })}
      </ul>
      {variant === 'rail' && onToggleCollapsed && (
        <div className="hidden border-t border-border p-3 lg:block">
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? 'Menyunu genişləndir' : 'Menyunu daralt'}
            aria-expanded={!collapsed}
            className="flex h-10 w-full items-center justify-center rounded-[var(--radius-control)] text-text-secondary hover:bg-neutral-bg"
          >
            {collapsed ? <ChevronsRight size={20} aria-hidden="true" /> : <ChevronsLeft size={20} aria-hidden="true" />}
          </button>
        </div>
      )}
    </nav>
  )
}
