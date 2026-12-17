import { ChartPie, LayoutDashboard, Repeat, Users, Wallet } from 'lucide-react'

export const NAV_ITEMS = [
  { page: 'dashboard', path: '/analytics/dashboard', label: 'Ümumi panel', icon: LayoutDashboard, permission: 'analytics.view' },
  { page: 'users', path: '/analytics/users', label: 'Ümumi statistika', icon: Users, permission: 'analytics.view_details' },
  // `related`: pages outside the menu (opened from cards) shown as part of this section (user, 14.12.2026)
  { page: 'subscriptions', path: '/analytics/subscriptions', label: 'Abunəliklər', icon: Repeat, permission: 'analytics.view_details', related: ['/analytics/events', '/analytics/vehicles'] },
  // Aggregates need analytics.view only; the drill-down inside the page needs analytics.view_details.
  { page: 'lifecycle', path: '/analytics/subscription-analytics', label: 'Abunəlik analitikası', icon: ChartPie, permission: 'analytics.view' },
  // How subscriptions are paid: virtual balance / operator balance / card (user, 13.12.2026)
  { page: 'chargeAnalytics', path: '/analytics/charge-analytics', label: 'Charge analitikası', icon: Wallet, permission: 'analytics.view', related: ['/analytics/charges'] },
]

export const DEFAULT_PATH = '/analytics/dashboard'
