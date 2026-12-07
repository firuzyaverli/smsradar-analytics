import { ChartPie, LayoutDashboard, Repeat, Users } from 'lucide-react'

export const NAV_ITEMS = [
  { page: 'dashboard', path: '/analytics/dashboard', label: 'Ümumi panel', icon: LayoutDashboard, permission: 'analytics.view' },
  { page: 'users', path: '/analytics/users', label: 'Ümumi statistika', icon: Users, permission: 'analytics.view_details' },
  { page: 'subscriptions', path: '/analytics/subscriptions', label: 'Abunəliklər', icon: Repeat, permission: 'analytics.view_details' },
  // Aggregates need analytics.view only; the drill-down inside the page needs analytics.view_details.
  { page: 'lifecycle', path: '/analytics/subscription-analytics', label: 'Abunəlik analitikası', icon: ChartPie, permission: 'analytics.view' },
]

export const DEFAULT_PATH = '/analytics/dashboard'
