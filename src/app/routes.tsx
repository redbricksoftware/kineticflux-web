import { Outlet, Route, Routes as RRRoutes, Navigate } from 'react-router';
import { PermissionENUM } from '@integrationbuilder/shared-dto';
import { LoginPage } from '@/pages/LoginPage/LoginPage';
import { NotAuthorizedPage } from '@/pages/NotAuthorizedPage/NotAuthorizedPage';
import { NotFoundPage } from '@/pages/NotFoundPage/NotFoundPage';
import { AppShell } from '@/components/shell/AppShell';
import { RequireAuth } from '@/auth/guards/RequireAuth';
import { RequirePermission } from '@/auth/guards/RequirePermission';

// Phase B placeholders — Phase C/D/E replace these
function FlowsPlaceholder() {
  return <div className="p-6">Flows canvas — Phase C</div>;
}
function ProfilePlaceholder() {
  return <div className="p-6">Profile — Phase C</div>;
}
function UsersPlaceholder() {
  return <div className="p-6">Users — Phase D</div>;
}
function OrgsPlaceholder() {
  return <div className="p-6">Organizations — Phase E</div>;
}

export function Routes() {
  return (
    <RRRoutes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/403" element={<NotAuthorizedPage />} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/" element={<Navigate to="/flows/demo" replace />} />
        <Route path="/flows/:id" element={<FlowsPlaceholder />} />
        <Route path="/settings/profile" element={<ProfilePlaceholder />} />
        <Route
          element={
            <RequirePermission permissions={[PermissionENUM.PLATFORM_ADMIN]}>
              <Outlet />
            </RequirePermission>
          }
        >
          <Route path="/admin/users" element={<UsersPlaceholder />} />
          <Route path="/admin/users/:userId" element={<UsersPlaceholder />} />
          <Route path="/admin/organizations" element={<OrgsPlaceholder />} />
          <Route path="/admin/organizations/:orgId" element={<OrgsPlaceholder />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </RRRoutes>
  );
}
