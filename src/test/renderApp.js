import { render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { DEMO_CONFIG } from '@/modules/analytics/mock/config'
import { MockAuthProvider } from '@/modules/analytics/permissions/MockAuthProvider'
import { createAnalyticsService } from '@/modules/analytics/services/analyticsService'
import { AnalyticsServiceProvider, ClockProvider, DatasetBoundsProvider } from '@/modules/analytics/services/ServiceContext'
import { analyticsRoutes } from '@/modules/analytics/routes/routes'
import { openAnalyticsDb } from '@/modules/analytics/storage/db'

export const TEST_NOW = new Date('2026-12-02T08:00:00Z')
let n = 0

export function createTestService(now = TEST_NOW) {
  const db = openAnalyticsDb(`app-db-${++n}-${Math.random()}`)
  return createAnalyticsService({ getDb: () => db, now: () => now, demoConfig: { ...DEMO_CONFIG, baseUsers: 300 } })
}

export function renderApp({ path = '/analytics/dashboard', permissions, service, now = TEST_NOW } = {}) {
  const router = createMemoryRouter(analyticsRoutes, { initialEntries: [path] })
  const svc = service ?? createTestService(now)
  const utils = render(
    <ClockProvider now={() => now}>
      <MockAuthProvider {...(permissions ? { permissions } : {})}>
        <AnalyticsServiceProvider service={svc}>
          <DatasetBoundsProvider>
            <RouterProvider router={router} />
          </DatasetBoundsProvider>
        </AnalyticsServiceProvider>
      </MockAuthProvider>
    </ClockProvider>,
  )
  return { ...utils, router, service: svc }
}
