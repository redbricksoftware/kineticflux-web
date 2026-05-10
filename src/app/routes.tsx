import {
  Outlet,
  Route,
  Navigate,
  createBrowserRouter,
  createRoutesFromElements,
} from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/dist/shared/enums';
import { LoginPage } from '@/pages/LoginPage/LoginPage';
import { NotAuthorizedPage } from '@/pages/NotAuthorizedPage/NotAuthorizedPage';
import { NotFoundPage } from '@/pages/NotFoundPage/NotFoundPage';
import { FlowsCanvasPage } from '@/pages/FlowsCanvasPage/FlowsCanvasPage';
import { FlowsListPage } from '@/pages/FlowsListPage/FlowsListPage';
import { HomePage } from '@/pages/HomePage/HomePage';
import { LogsPage } from '@/pages/LogsPage/LogsPage';
import { SchedulesPage } from '@/pages/SchedulesPage/SchedulesPage';
import { ProfilePage } from '@/pages/settings/ProfilePage/ProfilePage';
import { SettingsLayout } from '@/pages/settings/SettingsLayout';
import { AssistOrgConfigPage } from '@/pages/settings/AssistOrgConfigPage/AssistOrgConfigPage';
import { UsageAndBudgetPage } from '@/pages/settings/UsageAndBudgetPage';
import { ConnectorsPage } from '@/pages/ConnectorsPage/ConnectorsPage';
import { UsersPage } from '@/pages/admin/UsersPage/UsersPage';
import { UserDetailPage } from '@/pages/admin/UserDetailPage/UserDetailPage';
import { OrganizationsPage } from '@/pages/admin/OrganizationsPage/OrganizationsPage';
import { OrganizationDetailPage } from '@/pages/admin/OrganizationDetailPage/OrganizationDetailPage';
import { ComponentAIMetadataPage } from '@/pages/admin/ComponentAIMetadataPage/ComponentAIMetadataPage';
import { TemplatesAdminPage } from '@/pages/admin/TemplatesAdminPage/TemplatesAdminPage';
import TemplateEditorPage from '@/pages/admin/TemplateEditor';
import { AssistConfigPage } from '@/pages/admin/AssistConfigPage';
import { TokenSvcAdminPage } from '@/pages/admin/TokenSvcAdminPage';
import { SecretsPage } from '@/pages/SecretsPage/SecretsPage';
import { RunInspectPage } from '@/pages/RunInspectPage/RunInspectPage';
import { AppShell } from '@/components/shell/AppShell';
import { RequireAuth } from '@/auth/guards/RequireAuth';
import { RequirePermission } from '@/auth/guards/RequirePermission';

export const router = createBrowserRouter(
  createRoutesFromElements(
    <Route>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/403" element={<NotAuthorizedPage />} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="/home" element={<HomePage />} />
        <Route path="/flows" element={<FlowsListPage />} />
        <Route path="/flows/:id" element={<FlowsCanvasPage />} />
        <Route path="/logs" element={<LogsPage />} />
        <Route path="/organizations/:orgId/runs/:flowRunId/inspect" element={<RunInspectPage />} />
        <Route path="/schedules" element={<SchedulesPage />} />
        <Route path="/secrets" element={<SecretsPage />} />
        <Route path="/settings" element={<SettingsLayout />}>
          <Route path="profile" element={<ProfilePage />} />
        </Route>
        <Route path="/organizations/:orgId/settings" element={<SettingsLayout />}>
          <Route
            path="assist"
            element={
              <RequirePermission permissions={[PermissionENUM.ASSIST_ORG_CONFIGURE]}>
                <AssistOrgConfigPage />
              </RequirePermission>
            }
          />
          <Route path="usage" element={<UsageAndBudgetPage />} />
          <Route path="connectors" element={<ConnectorsPage />} />
        </Route>
        <Route
          element={
            <RequirePermission permissions={[PermissionENUM.PLATFORM_ADMIN]}>
              <Outlet />
            </RequirePermission>
          }
        >
          <Route path="/admin/users" element={<UsersPage />} />
          <Route path="/admin/users/:userId" element={<UserDetailPage />} />
          <Route path="/admin/organizations" element={<OrganizationsPage />} />
          <Route path="/admin/organizations/:orgId" element={<OrganizationDetailPage />} />
          <Route path="/admin/component-ai-metadata" element={<ComponentAIMetadataPage />} />
          <Route path="/admin/templates" element={<TemplatesAdminPage />} />
          <Route path="/admin/templates/:templateId/edit" element={<TemplateEditorPage />} />
          <Route path="/admin/assist-config" element={<AssistConfigPage />} />
          <Route path="/admin/token-svc/*" element={<TokenSvcAdminPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Route>,
  ),
);
