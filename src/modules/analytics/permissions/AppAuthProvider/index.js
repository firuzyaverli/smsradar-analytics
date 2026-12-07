import { MockAuthProvider } from '../MockAuthProvider'
import { BackendAuthProvider } from '../PermissionContext'

/** Mock auth only in development and test; production always uses the backend provider. */
export function resolveAuthMode(mode) {
  return mode === 'development' || mode === 'test' ? 'mock' : 'backend'
}

export function AppAuthProvider({ children }) {
  // `import.meta.env.PROD` is a build-time constant, so the mock branch is removed from production bundles.
  if (import.meta.env.PROD || resolveAuthMode(import.meta.env.MODE) === 'backend') {
    return <BackendAuthProvider>{children}</BackendAuthProvider>
  }
  return <MockAuthProvider>{children}</MockAuthProvider>
}
