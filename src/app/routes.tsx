import {
  Outlet,
  Route,
  Navigate,
  createBrowserRouter,
  createRoutesFromElements,
} from 'react-router';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { LoginPage } from '@/pages/LoginPage/LoginPage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/ResetPasswordPage/ResetPasswordPage';
import { NotAuthorizedPage } from '@/pages/NotAuthorizedPage/NotAuthorizedPage';
import { NotFoundPage } from '@/pages/NotFoundPage/NotFoundPage';
import { FlowsCanvasPage } from '@/pages/FlowsCanvasPage/FlowsCanvasPage';
import { FlowsListPage } from '@/pages/FlowsListPage/FlowsListPage';
import { HomePage } from '@/pages/HomePage/HomePage';
import { LogsPage } from '@/pages/LogsPage/LogsPage';
import { ProfilePage } from '@/pages/settings/ProfilePage/ProfilePage';
import { SettingsLayout } from '@/pages/settings/SettingsLayout';
import { AssistOrgConfigPage } from '@/pages/settings/AssistOrgConfigPage/AssistOrgConfigPage';
import { UsageAndBudgetPage } from '@/pages/settings/UsageAndBudgetPage';
import { UsageRawEventsPage } from '@/pages/settings/UsageRawEventsPage';
import { ConnectorsPage } from '@/pages/ConnectorsPage/ConnectorsPage';
import { VaultSettingsPage } from '@/pages/settings/VaultSettingsPage/VaultSettingsPage';
import { AgentsPage } from '@/pages/settings/AgentsPage/AgentsPage';
import { UsersPage } from '@/pages/admin/UsersPage/UsersPage';
import { UserDetailPage } from '@/pages/admin/UserDetailPage/UserDetailPage';
import { OrganizationsPage } from '@/pages/admin/OrganizationsPage/OrganizationsPage';
import { OrganizationDetailPage } from '@/pages/admin/OrganizationDetailPage/OrganizationDetailPage';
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
import { RouteErrorPage } from '@/app/RouteErrorPage';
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
import { PlatformQueueHealthPage } from '@/pages/platform/PlatformQueueHealthPage/PlatformQueueHealthPage';
import { PlatformWebhookDeliverabilityPage } from '@/pages/platform/PlatformWebhookDeliverabilityPage/PlatformWebhookDeliverabilityPage';
import { PlatformConnectorVendorHealthPage } from '@/pages/platform/PlatformConnectorVendorHealthPage/PlatformConnectorVendorHealthPage';
import { PlatformCostUsagePage } from '@/pages/platform/PlatformCostUsagePage/PlatformCostUsagePage';
import { DeletedFlowsPage } from '@/pages/platform/DeletedFlowsPage/DeletedFlowsPage';
import { ComponentGalleryPage } from '@/pages/dev/ComponentGalleryPage';

export const router = createBrowserRouter(
  createRoutesFromElements(
    <Route>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/auth/reset-password" element={<ResetPasswordPage />} />
      <Route path="/403" element={<NotAuthorizedPage />} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        {/* Pathless layout route carrying errorElement so a render throw in any
            child page renders RouteErrorPage inside AppShell's Outlet, preserving
            the app shell chrome instead of replacing AppShell itself (prod-review
            HIGH). errorElement on the AppShell route would blank the whole shell. */}
        <Route errorElement={<RouteErrorPage />}>
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="/home" element={<HomePage />} />
        {/* Dev-only QA surface — any authenticated user can view */}
        <Route path="/dev/components" element={<ComponentGalleryPage />} />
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
          errorElement={<RouteErrorPage />}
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
            path="usage/raw"
            element={
              <RequirePermission permissions={[PermissionENUM.ORGANIZATION_READ]}>
                <UsageRawEventsPage />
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
            path="agents"
            element={
              <RequirePermission permissions={[PermissionENUM.AGENT_READ]}>
                <AgentsPage />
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
          <Route path="/platform/queue-health" element={<PlatformQueueHealthPage />} />
          <Route path="/platform/webhook-deliverability" element={<PlatformWebhookDeliverabilityPage />} />
          <Route path="/platform/connector-vendor-health" element={<PlatformConnectorVendorHealthPage />} />
          <Route path="/platform/cost-usage" element={<PlatformCostUsagePage />} />
          <Route path="/platform/logs" element={<EventLogPage />} />
          <Route path="/platform/logs/tail" element={<EventLogTailPage />} />
          <Route path="/platform/impersonate/history" element={<ImpersonationHistoryPage />} />
          <Route path="/platform/impersonate/sessions/:id" element={<ImpersonationSessionDetailPage />} />
          <Route path="/platform/deleted-flows" element={<DeletedFlowsPage />} />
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
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Route>,
  ),
);
