// EvalRoute — thin wrapper that satisfies the unit-test contract.
// In the router (routes.tsx) this component is mounted inside the existing
// PLATFORM_ADMIN RequirePermission gate, so the outer guard is already
// applied. EvalRoute adds a second in-component guard as defence-in-depth
// (per the SECURITY comment in routes.tsx about client-side route guards).
import { Navigate } from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { useAuthStore } from '@/auth/authStore';
import { EvalAdminPage } from './EvalAdminPage';

export function EvalRoute() {
  const has = useAuthStore((s) => s.hasPermission);
  // PLATFORM_ADMIN is a platform-level permission — pass null for orgId.
  const allowed = has(null, PermissionENUM.PLATFORM_ADMIN);

  if (!allowed) return <Navigate to="/403" replace />;
  return <EvalAdminPage />;
}
