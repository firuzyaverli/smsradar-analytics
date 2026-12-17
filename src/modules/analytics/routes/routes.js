import { Suspense } from 'react'
import { Navigate } from 'react-router'
import { LoadingSkeleton } from '../components'
import { PendingFallback } from '../hooks/pendingQueries'
import { AnalyticsLayout } from '../layouts'
import { NotFound, PageError } from '../pages'
import { ChargeAnalyticsPage, ChargesPage, DashboardPage, EventsPage, SubscriptionAnalyticsPage, SubscriptionsPage, UsersPage, VehiclesPage } from './lazyPages'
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
    errorElement: <PageError />,
    children: [
      {
        // a page that fails is replaced alone: the header and the menu stay
        errorElement: <PageError />,
        children: [
          { index: true, element: <Navigate to={DEFAULT_PATH} replace /> },
          { path: 'dashboard', element: guard('analytics.view', <DashboardPage />) },
          // Gündəlik statistika was merged into Ümumi statistika (old links keep working).
          { path: 'statistics', element: <Navigate to="/analytics/users" replace /> },
          { path: 'users', element: guard('analytics.view_details', <UsersPage />) },
          { path: 'vehicles', element: guard('analytics.view_details', <VehiclesPage />) },
          { path: 'subscriptions', element: guard('analytics.view_details', <SubscriptionsPage />) },
          { path: 'subscription-analytics', element: guard('analytics.view', <SubscriptionAnalyticsPage />) },
          // Abunəlik hadisələri: opened from the Ümumi panel Aktivləşən / Deaktiv olan cards (not in the menu)
          { path: 'events', element: guard('analytics.view_details', <EventsPage />) },
          { path: 'charges', element: guard('analytics.view_details', <ChargesPage />) },
          { path: 'charge-analytics', element: guard('analytics.view', <ChargeAnalyticsPage />) },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFound /> },
]
