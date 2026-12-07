import { AppAuthProvider } from '@/modules/analytics/permissions/AppAuthProvider'
import { AnalyticsServiceProvider, DatasetBoundsProvider } from '@/modules/analytics/services/ServiceContext'

export function AppProviders({ children }) {
  return (
    <AppAuthProvider>
      <AnalyticsServiceProvider>
        <DatasetBoundsProvider>{children}</DatasetBoundsProvider>
      </AnalyticsServiceProvider>
    </AppAuthProvider>
  )
}
