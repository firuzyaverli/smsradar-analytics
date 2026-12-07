import { useMemo } from 'react'
import { ALL_PERMISSIONS, AuthStateProvider } from '../PermissionContext'

/**
 * Development/test-only auth (spec §13). Permissions can be changed ONLY by passing the
 * `permissions` prop (provider override) — e.g. in unit/integration tests.
 * Not used in production builds (see AppAuthProvider).
 */

const DEMO_USER = { id: 'demo-admin', name: 'Demo admin' }

export function MockAuthProvider({ permissions = ALL_PERMISSIONS, user = DEMO_USER, children }) {
  const key = [...permissions].sort().join(',')
  const value = useMemo(
    () => ({ status: 'authenticated', user, permissions: new Set(key ? (key.split(',')) : []) }),
    [key, user],
  )
  return <AuthStateProvider value={value}>{children}</AuthStateProvider>
}
