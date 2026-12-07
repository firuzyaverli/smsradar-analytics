import { Suspense } from 'react'
import { Navigate } from 'react-router'
import { LoadingSkeleton } from '../components'
import { PendingFallback } from '../hooks/pendingQueries'
import { AnalyticsLayout } from '../layouts'
import { NotFound } from '../pages'
import { ChargesPage, DashboardPage, SubscriptionAnalyticsPage, SubscriptionsPage, UsersPage, VehiclesPage } from './lazyPages'
import { RequirePermission } from '../permissions'
import { DEFAULT_PATH } from './navigation'

const page = (element) => <Suspense fallback={<PendingFallback><LoadingSkeleton rows={4} label="Səhifə yüklənir…" /></PendingFallback>}>{element}</Suspense>

const guard = (permission, element) => (
  <RequirePermission permission="analytics.view">
    {permission === 'analytics.view' ? page(element) : <RequirePermission permission={permission}>{page(element)}</RequirePermission>}
  </RequirePermission>
)

/** Route table (spec §3). Detail pages need analytics.view AND analytics.view_details. */
export const analyticsRoutes = [
  { index: true, element: <Navigate to={DEFAULT_PATH} replace /> },
  {
    path: 'analytics',
    element: <AnalyticsLayout />,
    children: [
      { index: true, element: <Navigate to={DEFAULT_PATH} replace /> },
      { path: 'dashboard', element: guard('analytics.view', <DashboardPage />) },
      // Gündəlik statistika was merged into Ümumi statistika (old links keep working).
      { path: 'statistics', element: <Navigate to="/analytics/users" replace /> },
      { path: 'users', element: guard('analytics.view_details', <UsersPage />) },
      { path: 'vehicles', element: guard('analytics.view_details', <VehiclesPage />) },
      { path: 'subscriptions', element: guard('analytics.view_details', <SubscriptionsPage />) },
      { path: 'subscription-analytics', element: guard('analytics.view', <SubscriptionAnalyticsPage />) },
      { path: 'charges', element: guard('analytics.view_details', <ChargesPage />) },
      { path: '*', element: <NotFound /> },
    ],
  },
  { path: '*', element: <NotFound /> },
]
