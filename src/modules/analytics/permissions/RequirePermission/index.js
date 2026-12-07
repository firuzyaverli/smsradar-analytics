import { AccessDenied } from '../../pages'
import { useAuth } from '../PermissionContext'

/** Route guard: renders Access Denied when a direct route is opened without the permission. */
export function RequirePermission({ permission, children }) {
  const auth = useAuth()
  if (!auth.permissions.has(permission)) return <AccessDenied unconfigured={auth.status === 'unconfigured'} />
  return <>{children}</>
}
