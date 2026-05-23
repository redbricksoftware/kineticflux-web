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
import { VaultSettingsPage } from '@/pages/settings/VaultSettingsPage/VaultSettingsPage';
import { UsersPage } from '@/pages/admin/UsersPage/UsersPage';
import { UserDetailPage } from '@/pages/admin/UserDetailPage/UserDetailPage';
import { OrganizationsPage } from '@/pages/admin/OrganizationsPage/OrganizationsPage';
import { OrganizationDetailPage } from '@/pages/admin/OrganizationDetailPage/OrganizationDetailPage';
import { VaultAdminTab } from '@/pages/admin/OrganizationDetailPage/VaultAdminTab';
import { ComponentAIMetadataPage } from '@/pages/admin/ComponentAIMetadataPage/ComponentAIMetadataPage';
import { TemplatesAdminPage } from '@/pages/admin/TemplatesAdminPage/TemplatesAdminPage';
import TemplateEditorPage from '@/pages/admin/TemplateEditor';
import { AssistConfigPage } from '@/pages/admin/AssistConfigPage';
import { TokenSvcAdminPage } from '@/pages/admin/TokenSvcAdminPage';
import { EvalRoute } from '@/pages/admin/eval/EvalRoute';
import { DependencyGraphPage } from '@/pages/admin/DependencyGraphPage';
import { QuotesListPage } from '@/pages/quotes/QuotesListPage';
import { QuoteDetailPage } from '@/pages/quotes/QuoteDetailPage';
import { AdminQuotesListPage } from '@/pages/admin/quotes/AdminQuotesListPage';
import { AdminQuoteDetailPage } from '@/pages/admin/quotes/AdminQuoteDetailPage';
import { ProServiceQuoteSettingsPage } from '@/pages/admin/settings/ProServiceQuoteSettingsPage';
import { SecretsPage } from '@/pages/SecretsPage/SecretsPage';
import { RunInspectPage } from '@/pages/RunInspectPage/RunInspectPage';
import { AppShell } from '@/components/shell/AppShell';
import { RequireAuth } from '@/auth/guards/RequireAuth';
import { RequirePermission } from '@/auth/guards/RequirePermission';
import { PlatformLayout } from '@/pages/platform/PlatformLayout/PlatformLayout';
import { DashboardPage as PlatformDashboardPage } from '@/pages/platform/DashboardPage/DashboardPage';
import { FlowsInventoryPage } from '@/pages/platform/FlowsInventoryPage/FlowsInventoryPage';
import { DriftHeatmapPage } from '@/pages/platform/DriftHeatmapPage/DriftHeatmapPage';
import { FailedRunsPage } from '@/pages/platform/FailedRunsPage/FailedRunsPage';
import { AuditLogPage } from '@/pages/platform/AuditLogPage/AuditLogPage';
import { EventLogPage } from '@/pages/platform/EventLogPage/EventLogPage';
import { EventLogTailPage } from '@/pages/platform/EventLogPage/EventLogTailPage';
import { FlowReadOnlyPage } from '@/pages/platform/FlowReadOnlyPage/FlowReadOnlyPage';
import { ImpersonationHistoryPage } from '@/pages/platform/ImpersonationHistoryPage/ImpersonationHistoryPage';
import { ImpersonationSessionDetailPage } from '@/pages/platform/ImpersonationSessionDetailPage/ImpersonationSessionDetailPage';
import { PlatformHealthPage } from '@/pages/platform/PlatformHealthPage/PlatformHealthPage';

export const router = createBrowserRouter(
  createRoutesFromElements(
    <Route>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/403" element={<NotAuthorizedPage />} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="/home" element={<HomePage />} />
        {/* SECURITY (audit web-M6): client-side route guards as defense-in-
            depth alongside the svc-side @RequirePermissions guards. Server
            remains the source of truth — these only hide the page shell. */}
        <Route
          path="/flows"
          element={
            <RequirePermission permissions={[PermissionENUM.FLOW_READ]}>
              <FlowsListPage />
            </RequirePermission>
          }
        />
        <Route
          path="/flows/:id"
          element={
            <RequirePermission permissions={[PermissionENUM.FLOW_READ]}>
              <FlowsCanvasPage />
            </RequirePermission>
          }
        />
        <Route
          path="/logs"
          element={
            <RequirePermission permissions={[PermissionENUM.FLOW_READ]}>
              <LogsPage />
            </RequirePermission>
          }
        />
        <Route
          path="/quotes"
          element={
            <RequirePermission permissions={[PermissionENUM.PRO_SERVICE_QUOTE_VIEW]}>
              <QuotesListPage />
            </RequirePermission>
          }
        />
        <Route
          path="/quotes/:id"
          element={
            <RequirePermission permissions={[PermissionENUM.PRO_SERVICE_QUOTE_VIEW]}>
              <QuoteDetailPage />
            </RequirePermission>
          }
        />
        <Route
          path="/organizations/:orgId/runs/:flowRunId/inspect"
          element={
            <RequirePermission permissions={[PermissionENUM.FLOW_READ]}>
              <RunInspectPage />
            </RequirePermission>
          }
        />
        <Route
          path="/schedules"
          element={
            <RequirePermission permissions={[PermissionENUM.FLOW_READ]}>
              <SchedulesPage />
            </RequirePermission>
          }
        />
        <Route element={<SettingsLayout />}>
          <Route
            path="/secrets"
            element={
              <RequirePermission permissions={[PermissionENUM.SECRET_MANAGE]}>
                <SecretsPage />
              </RequirePermission>
            }
          />
        </Route>
        <Route path="/settings" element={<SettingsLayout />}>
          <Route path="profile" element={<ProfilePage />} />
        </Route>
        <Route
          path="/organizations/:orgId/admin/dependency-graph"
          element={
            <RequirePermission permissions={[PermissionENUM.ORG_DEPENDENCY_GRAPH_READ]}>
              <DependencyGraphPage />
            </RequirePermission>
          }
        />
        <Route path="/organizations/:orgId/settings" element={<SettingsLayout />}>
          <Route
            path="assist"
            element={
              <RequirePermission permissions={[PermissionENUM.ASSIST_ORG_CONFIGURE]}>
                <AssistOrgConfigPage />
              </RequirePermission>
            }
          />
          <Route
            path="usage"
            element={
              <RequirePermission permissions={[PermissionENUM.ORGANIZATION_READ]}>
                <UsageAndBudgetPage />
              </RequirePermission>
            }
          />
          <Route
            path="connectors"
            element={
              <RequirePermission permissions={[PermissionENUM.CONNECTOR_MANAGE]}>
                <ConnectorsPage />
              </RequirePermission>
            }
          />
          <Route
            path="vault"
            element={
              <RequirePermission permissions={[PermissionENUM.MANAGE_ORG_VAULT, PermissionENUM.VIEW_ORG_VAULT_STATUS]}>
                <VaultSettingsPage />
              </RequirePermission>
            }
          />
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
          <Route path="/admin/organizations/:orgId/vault" element={<VaultAdminTab />} />
          <Route path="/admin/component-ai-metadata" element={<ComponentAIMetadataPage />} />
          <Route path="/admin/templates" element={<TemplatesAdminPage />} />
          <Route path="/admin/templates/:templateId/edit" element={<TemplateEditorPage />} />
          <Route path="/admin/assist-config" element={<AssistConfigPage />} />
          <Route path="/admin/token-svc/*" element={<TokenSvcAdminPage />} />
          <Route path="/admin/eval/*" element={<EvalRoute />} />
          <Route path="/admin/quotes" element={<AdminQuotesListPage />} />
          <Route path="/admin/quotes/:id" element={<AdminQuoteDetailPage />} />
          <Route path="/admin/settings/pro-service-quotes" element={<ProServiceQuoteSettingsPage />} />
        </Route>
        <Route
          element={
            <RequirePermission permissions={[PermissionENUM.PLATFORM_ADMIN]}>
              <PlatformLayout />
            </RequirePermission>
          }
        >
          <Route path="/platform" element={<PlatformDashboardPage />} />
          <Route path="/platform/flows" element={<FlowsInventoryPage />} />
          <Route path="/platform/drift" element={<DriftHeatmapPage />} />
          <Route path="/platform/runs/failed" element={<FailedRunsPage />} />
          <Route path="/platform/audit" element={<AuditLogPage />} />
          <Route path="/platform/health" element={<PlatformHealthPage />} />
          <Route path="/platform/logs" element={<EventLogPage />} />
          <Route path="/platform/logs/tail" element={<EventLogTailPage />} />
          <Route path="/platform/impersonate/history" element={<ImpersonationHistoryPage />} />
          <Route path="/platform/impersonate/sessions/:id" element={<ImpersonationSessionDetailPage />} />
        </Route>
        {/* Full-screen platform flow viewer — mounted OUTSIDE PlatformLayout so the
            canvas (and future canvas embed) can use the full viewport. */}
        <Route
          path="/platform/flows/:orgId/:flowId"
          element={
            <RequirePermission permissions={[PermissionENUM.PLATFORM_ADMIN]}>
              <FlowReadOnlyPage />
            </RequirePermission>
          }
        />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Route>,
  ),
);
