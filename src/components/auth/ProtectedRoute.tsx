import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { hasPermission, type Permission } from '@/lib/roles'
import { ForbiddenState, LoadingState } from '@/components/common/StateViews'

export function ProtectedRoute({
  children,
  requiredPermission,
}: {
  children: React.ReactNode
  requiredPermission?: Permission
}) {
  const { session, profile, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl p-8">
        <LoadingState rows={5} label="Checking session..." />
      </div>
    )
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (profile && !profile.is_active) {
    return (
      <div className="mx-auto max-w-xl p-8">
        <ForbiddenState message="Your account has been deactivated. Contact the shop owner." />
      </div>
    )
  }

  if (requiredPermission && profile && !hasPermission(profile.role, requiredPermission)) {
    return <ForbiddenState />
  }

  return <>{children}</>
}
