import { lazy } from 'react'

/**
 * Pages are code-split: the first screen downloads only its own section. The other sections the
 * user may open are preloaded right after (preloadPages; a denied section's chunk is never loaded),
 * so a tab switch never waits on the network (the short switch loading lives in AnalyticsLayout).
 * Once a chunk is loaded the page renders directly — React.lazy would still suspend for a tick.
 */
const preloaders = []

function lazyPage(permission, load) {
  let Loaded = null
  const loadOnce = () =>
    load().then((C) => {
      Loaded = C
      return { default: C }
    })
  const Lazy = lazy(loadOnce)
  preloaders.push({ permission, load: loadOnce })
  return function Page() {
    return Loaded ? <Loaded /> : <Lazy />
  }
}

export const DashboardPage = lazyPage('analytics.view', () => import('../pages/Dashboard').then((m) => m.DashboardPage))
export const UsersPage = lazyPage('analytics.view_details', () => import('../pages/Users').then((m) => m.UsersPage))
export const VehiclesPage = lazyPage('analytics.view_details', () => import('../pages/Vehicles').then((m) => m.VehiclesPage))
export const SubscriptionsPage = lazyPage('analytics.view_details', () => import('../pages/Subscriptions').then((m) => m.SubscriptionsPage))
export const SubscriptionAnalyticsPage = lazyPage('analytics.view', () =>
  import('../pages/SubscriptionAnalytics').then((m) => m.SubscriptionAnalyticsPage),
)
export const EventsPage = lazyPage('analytics.view_details', () => import('../pages/Events').then((m) => m.EventsPage))
export const ChargeAnalyticsPage = lazyPage('analytics.view', () => import('../pages/ChargeAnalytics').then((m) => m.ChargeAnalyticsPage))
export const ChargesPage = lazyPage('analytics.view_details', () => import('../pages/Charges').then((m) => m.ChargesPage))

/** Downloads the chunks of the sections the user may open (and the chart library) in the background. Failures are ignored: the route retries on open. */
export function preloadPages(can) {
  if (!can('analytics.view')) return
  for (const p of preloaders) if (can(p.permission)) p.load().catch(() => undefined)
  import('../charts/apexCore').catch(() => undefined)
}
