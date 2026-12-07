import { createContext, useContext, useMemo } from 'react'
import { PERMISSIONS } from '../../registry/enums'

/**
 * Permission model (spec §13). Frontend checks only hide/disable UI — real authorization
 * must be enforced by the backend.
 *
 * Permissions come exclusively from an auth provider. There is deliberately NO way to change
 * them through URL query/hash, localStorage, sessionStorage or production UI controls.
 */

const AuthContext = createContext(null)

export function AuthStateProvider({ value, children }) {
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside an auth provider')
  return ctx
}

export function usePermission(permission) {
  return useAuth().permissions.has(permission)
}

/** Production auth placeholder: no permissions until the real auth/backend is connected. */
export function BackendAuthProvider({ children }) {
  const value = useMemo(() => ({ status: 'unconfigured', user: null, permissions: new Set() }), [])
  return <AuthStateProvider value={value}>{children}</AuthStateProvider>
}

export const ALL_PERMISSIONS = PERMISSIONS
