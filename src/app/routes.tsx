import { lazy, Suspense, type ReactNode } from 'react';
import {
  Outlet,
  Route,
  Navigate,
  createBrowserRouter,
  createRoutesFromElements,
} from 'react-router';
import { useTranslation } from 'react-i18next';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { ElevationConfirmDialog } from '@/components/shell/ElevationConfirmDialog';
import { LoadingState } from '@/components/ui/page';
import { LoginPage } from '@/pages/LoginPage/LoginPage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage/ForgotPasswordPage';
import { OAuthConsentPage } from '@/pages/OAuthConsentPage/OAuthConsentPage';
import { NotAuthorizedPage } from '@/pages/NotAuthorizedPage/NotAuthorizedPage';
import { NotFoundPage } from '@/pages/NotFoundPage/NotFoundPage';
import { FlowsListPage } from '@/pages/FlowsListPage/FlowsListPage';
import { ConnectorsPage } from '@/pages/ConnectorsPage/ConnectorsPage';
import { SecretsPage } from '@/pages/SecretsPage/SecretsPage';
import { AppShell } from '@/components/shell/AppShell';
import { RouteErrorPage } from '@/app/RouteErrorPage';
import { RootErrorPage } from '@/app/RootErrorPage';
import { RequireAuth } from '@/auth/guards/RequireAuth';
import { RequirePasswordChanged } from '@/auth/guards/RequirePasswordChanged';
import { RequirePermission } from '@/auth/guards/RequirePermission';

// ── Code-split heavy, permission-gated route trees ───────────────────────────
// Task 0.3: the always-needed core (login/auth, flows list+canvas, logs,
// connectors, secrets, shell, guards) stays eagerly imported so first paint and
// the central canvas feature carry no Suspense churn. Everything below is gated
// behind a permission most users never hold (platform admin, org admin, settings
// trees, run-inspect, the dev gallery), so it is split into its own chunks and
// only fetched once the user actually navigates there AND the guard passes.
//
// HomePage is ALSO lazy (WEB-PERF-010) despite being the default post-login
// destination: it statically imports chart-backed widgets
// (ThroughputChart/ConnectorHealthDonut), and being a static route import put
// vendor-charts (+ vendor-d3) in the entry graph and
// modulepreloaded on first paint for every user, including on /login and for
// users who navigate straight to /flows and never open the dashboard.
//
// All target pages are *named* exports except TemplateEditorPage (default), so
// the named ones go through the `default:` shim React.lazy requires.

const HomePage = lazy(() =>
  import('@/pages/HomePage/HomePage').then((m) => ({ default: m.HomePage })),
);
const FlowsCanvasPage = lazy(() =>
  import('@/pages/FlowsCanvasPage/FlowsCanvasPage').then((m) => ({ default: m.FlowsCanvasPage })),
);
const OrgAssistPage = lazy(() =>
  import('@/pages/OrgAssist/OrgAssistPage').then((m) => ({ default: m.OrgAssistPage })),
);
const LogsPage = lazy(() =>
  import('@/pages/LogsPage/LogsPage').then((m) => ({ default: m.LogsPage })),
);

// Settings tree
const SettingsLayout = lazy(() =>
  import('@/pages/settings/SettingsLayout').then((m) => ({ default: m.SettingsLayout })),
);
// These rate a new password, with dictionaries of 1.7 MB (web-062-02).
const ResetPasswordPage = lazy(() =>
  import('@/pages/ResetPasswordPage/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
);
const AcceptInvitationPage = lazy(() =>
  import('@/pages/AcceptInvitationPage/AcceptInvitationPage').then((m) => ({ default: m.AcceptInvitationPage })),
);
const MembersSettingsPage = lazy(() =>
  import('@/pages/settings/MembersSettingsPage/MembersSettingsPage').then((m) => ({ default: m.MembersSettingsPage })),
);
const ChangePasswordPage = lazy(() =>
  import('@/pages/ChangePasswordPage/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage })),
);
const ProfilePage = lazy(() =>
  import('@/pages/settings/ProfilePage/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const ConnectedAppsPage = lazy(() =>
  import('@/pages/settings/ConnectedAppsPage/ConnectedAppsPage').then((m) => ({ default: m.ConnectedAppsPage })),
);
const AssistOrgConfigPage = lazy(() =>
  import('@/pages/settings/AssistOrgConfigPage/AssistOrgConfigPage').then((m) => ({
    default: m.AssistOrgConfigPage,
  })),
);
const MyAssistConfigPage = lazy(() =>
  import('@/pages/settings/MyAssistConfigPage/MyAssistConfigPage').then((m) => ({
    default: m.MyAssistConfigPage,
  })),
);
const UsageAndBudgetPage = lazy(() =>
  import('@/pages/settings/UsageAndBudgetPage').then((m) => ({ default: m.UsageAndBudgetPage })),
);
const UsageRawEventsPage = lazy(() =>
  import('@/pages/settings/UsageRawEventsPage').then((m) => ({ default: m.UsageRawEventsPage })),
);
const VaultSettingsPage = lazy(() =>
  import('@/pages/settings/VaultSettingsPage/VaultSettingsPage').then((m) => ({
    default: m.VaultSettingsPage,
  })),
);
const AgentsPage = lazy(() =>
  import('@/pages/settings/AgentsPage/AgentsPage').then((m) => ({ default: m.AgentsPage })),
);
const McpServersPage = lazy(() =>
  import('@/pages/settings/McpServersPage/McpServersPage').then((m) => ({
    default: m.McpServersPage,
  })),
);
const McpServerDetail = lazy(() =>
  import('@/pages/settings/McpServersPage/McpServerDetail').then((m) => ({
    default: m.McpServerDetail,
  })),
);
const TierPolicyPage = lazy(() =>
  import('@/pages/settings/TierPolicyPage').then((m) => ({ default: m.TierPolicyPage })),
);
const BillingPage = lazy(() =>
  import('@/pages/settings/billing/BillingPage').then((m) => ({ default: m.BillingPage })),
);

// Admin tree
const UsersPage = lazy(() =>
  import('@/pages/admin/UsersPage/UsersPage').then((m) => ({ default: m.UsersPage })),
);
const UserDetailPage = lazy(() =>
  import('@/pages/admin/UserDetailPage/UserDetailPage').then((m) => ({ default: m.UserDetailPage })),
);
const OrganizationsPage = lazy(() =>
  import('@/pages/admin/OrganizationsPage/OrganizationsPage').then((m) => ({
    default: m.OrganizationsPage,
  })),
);
const OrganizationDetailPage = lazy(() =>
  import('@/pages/admin/OrganizationDetailPage/OrganizationDetailPage').then((m) => ({
    default: m.OrganizationDetailPage,
  })),
);
const ComponentAIMetadataPage = lazy(() =>
  import('@/pages/admin/ComponentAIMetadataPage/ComponentAIMetadataPage').then((m) => ({
    default: m.ComponentAIMetadataPage,
  })),
);
const TemplatesAdminPage = lazy(() =>
  import('@/pages/admin/TemplatesAdminPage/TemplatesAdminPage').then((m) => ({
    default: m.TemplatesAdminPage,
  })),
);
// Default export — no shim needed.
const TemplateEditorPage = lazy(() => import('@/pages/admin/TemplateEditor'));
const AssistConfigPage = lazy(() =>
  import('@/pages/admin/AssistConfigPage').then((m) => ({ default: m.AssistConfigPage })),
);
const ConnectorAppsPage = lazy(() =>
  import('@/pages/admin/ConnectorAppsPage').then((m) => ({ default: m.ConnectorAppsPage })),
);
const TokenSvcAdminPage = lazy(() =>
  import('@/pages/admin/TokenSvcAdminPage').then((m) => ({ default: m.TokenSvcAdminPage })),
);
const EvalRoute = lazy(() =>
  import('@/pages/admin/eval/EvalRoute').then((m) => ({ default: m.EvalRoute })),
);
const DependencyGraphPage = lazy(() =>
  import('@/pages/admin/DependencyGraphPage').then((m) => ({ default: m.DependencyGraphPage })),
);
const AdminQuotesListPage = lazy(() =>
  import('@/pages/admin/quotes/AdminQuotesListPage').then((m) => ({
    default: m.AdminQuotesListPage,
  })),
);
const AdminQuoteDetailPage = lazy(() =>
  import('@/pages/admin/quotes/AdminQuoteDetailPage').then((m) => ({
    default: m.AdminQuoteDetailPage,
  })),
);
const ProServiceQuoteSettingsPage = lazy(() =>
  import('@/pages/admin/settings/ProServiceQuoteSettingsPage').then((m) => ({
    default: m.ProServiceQuoteSettingsPage,
  })),
);
const ConsentNoticesPage = lazy(() =>
  import('@/pages/admin/ConsentNoticesPage/ConsentNoticesPage').then((m) => ({
    default: m.ConsentNoticesPage,
  })),
);
const CommunityTemplateReviewPage = lazy(() =>
  import('@/pages/admin/CommunityReviewPage/CommunityTemplateReviewPage').then((m) => ({
    default: m.CommunityTemplateReviewPage,
  })),
);
const CommunityReviewPage = lazy(() =>
  import('@/pages/admin/CommunityReviewPage/CommunityReviewPage').then((m) => ({
    default: m.CommunityReviewPage,
  })),
);
const FluxPricingPage = lazy(() =>
  import('@/pages/admin/FluxPricingPage').then((m) => ({ default: m.FluxPricingPage })),
);
const FluxReconDashboard = lazy(() =>
  import('@/pages/admin/FluxReconDashboard').then((m) => ({ default: m.FluxReconDashboard })),
);
const RateCardPage = lazy(() =>
  import('@/pages/admin/RateCardPage').then((m) => ({ default: m.RateCardPage })),
);

// Org-scoped quotes tree
const QuotesListPage = lazy(() =>
  import('@/pages/quotes/QuotesListPage').then((m) => ({ default: m.QuotesListPage })),
);
const QuoteDetailPage = lazy(() =>
  import('@/pages/quotes/QuoteDetailPage').then((m) => ({ default: m.QuoteDetailPage })),
);

// Run inspector
const RunInspectPage = lazy(() =>
  import('@/pages/RunInspectPage/RunInspectPage').then((m) => ({ default: m.RunInspectPage })),
);

// Platform tree
const PlatformLayout = lazy(() =>
  import('@/pages/platform/PlatformLayout/PlatformLayout').then((m) => ({
    default: m.PlatformLayout,
  })),
);
const PlatformDashboardPage = lazy(() =>
  import('@/pages/platform/DashboardPage/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const FlowsInventoryPage = lazy(() =>
  import('@/pages/platform/FlowsInventoryPage/FlowsInventoryPage').then((m) => ({
    default: m.FlowsInventoryPage,
  })),
);
const DriftHeatmapPage = lazy(() =>
  import('@/pages/platform/DriftHeatmapPage/DriftHeatmapPage').then((m) => ({
    default: m.DriftHeatmapPage,
  })),
);
const FlowInterfaceHealthPage = lazy(() =>
  import('@/pages/platform/FlowInterfaceHealthPage/FlowInterfaceHealthPage').then((m) => ({
    default: m.FlowInterfaceHealthPage,
  })),
);
const FailedRunsPage = lazy(() =>
  import('@/pages/platform/FailedRunsPage/FailedRunsPage').then((m) => ({
    default: m.FailedRunsPage,
  })),
);
const AuditLogPage = lazy(() =>
  import('@/pages/platform/AuditLogPage/AuditLogPage').then((m) => ({ default: m.AuditLogPage })),
);
const EventLogPage = lazy(() =>
  import('@/pages/platform/EventLogPage/EventLogPage').then((m) => ({ default: m.EventLogPage })),
);
const EventLogTailPage = lazy(() =>
  import('@/pages/platform/EventLogPage/EventLogTailPage').then((m) => ({
    default: m.EventLogTailPage,
  })),
);
const FlowReadOnlyPage = lazy(() =>
  import('@/pages/platform/FlowReadOnlyPage/FlowReadOnlyPage').then((m) => ({
    default: m.FlowReadOnlyPage,
  })),
);
const ImpersonationHistoryPage = lazy(() =>
  import('@/pages/platform/ImpersonationHistoryPage/ImpersonationHistoryPage').then((m) => ({
    default: m.ImpersonationHistoryPage,
  })),
);
const ImpersonationSessionDetailPage = lazy(() =>
  import('@/pages/platform/ImpersonationSessionDetailPage/ImpersonationSessionDetailPage').then(
    (m) => ({ default: m.ImpersonationSessionDetailPage }),
  ),
);
const PlatformHealthPage = lazy(() =>
  import('@/pages/platform/PlatformHealthPage/PlatformHealthPage').then((m) => ({
    default: m.PlatformHealthPage,
  })),
);
const PlatformQueueHealthPage = lazy(() =>
  import('@/pages/platform/PlatformQueueHealthPage/PlatformQueueHealthPage').then((m) => ({
    default: m.PlatformQueueHealthPage,
  })),
);
const PlatformWebhookDeliverabilityPage = lazy(() =>
  import('@/pages/platform/PlatformWebhookDeliverabilityPage/PlatformWebhookDeliverabilityPage').then(
    (m) => ({ default: m.PlatformWebhookDeliverabilityPage }),
  ),
);
const PlatformConnectorVendorHealthPage = lazy(() =>
  import('@/pages/platform/PlatformConnectorVendorHealthPage/PlatformConnectorVendorHealthPage').then(
    (m) => ({ default: m.PlatformConnectorVendorHealthPage }),
  ),
);
const PlatformCostUsagePage = lazy(() =>
  import('@/pages/platform/PlatformCostUsagePage/PlatformCostUsagePage').then((m) => ({
    default: m.PlatformCostUsagePage,
  })),
);
const DeletedFlowsPage = lazy(() =>
  import('@/pages/platform/DeletedFlowsPage/DeletedFlowsPage').then((m) => ({
    default: m.DeletedFlowsPage,
  })),
);
const UnbillableUsagePage = lazy(() =>
  import('@/pages/platform/UnbillableUsagePage/UnbillableUsagePage').then((m) => ({
    default: m.UnbillableUsagePage,
  })),
);
const PlatformRunDetailPage = lazy(() =>
  import('@/pages/platform/PlatformRunDetailPage/PlatformRunDetailPage').then((m) => ({
    default: m.PlatformRunDetailPage,
  })),
);

// DEV-only QA surface. `import.meta.env.DEV` is statically false in a prod
// build, so both this lazy ref and the gated <Route> below are tree-shaken out
// of the production bundle and the route is not reachable in prod.
const ComponentGalleryPage = import.meta.env.DEV
  ? lazy(() =>
      import('@/pages/dev/ComponentGalleryPage').then((m) => ({
        default: m.ComponentGalleryPage,
      })),
    )
  : null;

// Suspense fallback for lazy route chunks. A tiny component so it can pull the
// localized label via the i18n hook (routes.tsx itself is module-level config,
// not a component, so it can't call hooks directly).
function RouteFallback() {
  const { t } = useTranslation();
  return <LoadingState label={t('status.loading')} />;
}

// Wrap a lazily-loaded element subtree in the shared Suspense boundary. Kept
// OUTSIDE each <RequirePermission> so the guard still gates before the lazy
// chunk mounts/fetches.
function suspended(node: ReactNode): ReactNode {
  return <Suspense fallback={<RouteFallback />}>{node}</Suspense>;
}

export const router = createBrowserRouter(
  createRoutesFromElements(
    // Root boundary: catches everything the AppShell-branch boundary below
    // cannot see — the pre-auth pages, the RequireAuth / RequirePasswordChanged
    // guards, and AppShell's own chrome. Without it those throws fall through to
    // React Router's built-in error screen, which is unstyled, unlocalized, and
    // never reaches reportError.
    <Route errorElement={<RootErrorPage />}>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/auth/reset-password" element={suspended(<ResetPasswordPage />)} />
      {/* The path in the emails svc sends: forgotten passwords and new accounts. */}
      <Route path="/reset" element={suspended(<ResetPasswordPage />)} />
      <Route path="/invite" element={suspended(<AcceptInvitationPage />)} />
      <Route path="/403" element={<NotAuthorizedPage />} />
      {/* PL-1: forced temp-password change. Sibling of the AppShell branch (its
          own RequireAuth) so it renders chrome-less — it must be reachable by
          an authenticated user BEFORE RequirePasswordChanged would otherwise
          bounce them here from every other authenticated route. */}
      <Route path="/change-password" element={<RequireAuth>{suspended(<ChangePasswordPage />)}</RequireAuth>} />
      {/* MCP program C Task 14: OAuth 2.1 consent screen. Sibling of the
          AppShell branch (its own RequireAuth, no :orgId) — the ticket carries
          its own client/org/server/scope context resolved server-side, and
          eligibility (not RBAC) gates the Approve action. */}
      <Route path="/oauth/consent" element={<RequireAuth>{suspended(<><ElevationConfirmDialog /><OAuthConsentPage /></>)}</RequireAuth>} />
      <Route element={<RequireAuth><RequirePasswordChanged><AppShell /></RequirePasswordChanged></RequireAuth>}>
        {/* Pathless layout route carrying errorElement so a render throw in any
            child page renders RouteErrorPage inside AppShell's Outlet, preserving
            the app shell chrome instead of replacing AppShell itself (prod-review
            HIGH). errorElement on the AppShell route would blank the whole shell. */}
        <Route errorElement={<RouteErrorPage />}>
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="/home" element={suspended(<HomePage />)} />
        {/* Dev-only QA surface — any authenticated user can view. Registered
            ONLY in dev so it is tree-shaken from prod and not route-reachable. */}
        {ComponentGalleryPage ? (
          <Route path="/dev/components" element={suspended(<ComponentGalleryPage />)} />
        ) : null}
        {/* SECURITY (audit web-M6): client-side route guards as defense-in-
            depth alongside the svc-side @RequirePermissions guards. Server
            remains the source of truth — these only hide the page shell. */}
        <Route
          path="/assist"
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.FLOW_READ]}>
              <OrgAssistPage />
            </RequirePermission>,
          )}
        />
        <Route
          path="/assist/:conversationId"
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.FLOW_READ]}>
              <OrgAssistPage />
            </RequirePermission>,
          )}
        />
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
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.FLOW_READ]}>
              <FlowsCanvasPage />
            </RequirePermission>,
          )}
        />
        <Route
          path="/logs"
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.FLOW_READ]}>
              <LogsPage />
            </RequirePermission>,
          )}
        />
        <Route
          path="/quotes"
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.PRO_SERVICE_QUOTE_VIEW]}>
              <QuotesListPage />
            </RequirePermission>,
          )}
        />
        <Route
          path="/quotes/:id"
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.PRO_SERVICE_QUOTE_VIEW]}>
              <QuoteDetailPage />
            </RequirePermission>,
          )}
        />
        <Route
          path="/organizations/:orgId/runs/:flowRunId/inspect"
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.FLOW_READ]}>
              <RunInspectPage />
            </RequirePermission>,
          )}
        />
        <Route element={suspended(<SettingsLayout />)}>
          <Route
            path="/secrets"
            element={
              <RequirePermission permissions={[PermissionENUM.SECRET_MANAGE]}>
                <SecretsPage />
              </RequirePermission>
            }
          />
        </Route>
        <Route path="/settings" element={suspended(<SettingsLayout />)}>
          <Route path="profile" element={suspended(<ProfilePage />)} />
          <Route path="connected-apps" element={suspended(<ConnectedAppsPage />)} />
        </Route>
        <Route
          path="/organizations/:orgId/admin/dependency-graph"
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.ORG_DEPENDENCY_GRAPH_READ]}>
              <DependencyGraphPage />
            </RequirePermission>,
          )}
        />
        {/* Flux Credit pricing (credit-core plan, Workstream A): peg + tier-rate
            authoring is CONFIGURE, the recon dashboard is VIEW-only — both are
            distinct platform-level permissions per spec §8, not the blanket
            PLATFORM_ADMIN the rest of /admin/* relies on, so each gets its own
            top-level RequirePermission rather than nesting under the shared
            PLATFORM_ADMIN admin-Outlet group below. */}
        <Route
          path="/admin/flux-pricing"
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.FLUX_PRICING_CONFIGURE]}>
              <FluxPricingPage />
            </RequirePermission>,
          )}
        />
        <Route
          path="/admin/flux-reconciliation"
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.FLUX_PRICING_VIEW]}>
              <FluxReconDashboard />
            </RequirePermission>,
          )}
        />
        {/* Connector OAuth app credential store: gated on the dedicated
            CONNECTOR_APP_CONFIGURE permission (PLATFORM_ADMIN holds it via the
            RBAC seed) rather than the blanket PLATFORM_ADMIN the rest of
            /admin/* uses, so the capability can be delegated on its own —
            same shape as the Flux pricing routes above. */}
        <Route
          path="/admin/connector-apps"
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.CONNECTOR_APP_CONFIGURE]}>
              <ConnectorAppsPage />
            </RequirePermission>,
          )}
        />
        <Route path="/organizations/:orgId/settings" element={suspended(<SettingsLayout />)}>
          <Route
            path="assist"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.ASSIST_ORG_CONFIGURE]}>
                <AssistOrgConfigPage />
              </RequirePermission>,
            )}
          />
          <Route
            path="my-assist"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.FLOW_EDIT]}>
                <MyAssistConfigPage />
              </RequirePermission>,
            )}
          />
          <Route
            path="usage"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.ORGANIZATION_READ]}>
                <UsageAndBudgetPage />
              </RequirePermission>,
            )}
          />
          <Route
            path="usage/raw"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.ORGANIZATION_READ]}>
                <UsageRawEventsPage />
              </RequirePermission>,
            )}
          />
          <Route
            path="flux-rate-card"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.ORGANIZATION_READ]}>
                <RateCardPage />
              </RequirePermission>,
            )}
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
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.AGENT_READ]}>
                <AgentsPage />
              </RequirePermission>,
            )}
          />
          {/* MCP program D task 12: virtual MCP servers settings list surface.
              Detail tabs (flow assignment, OAuth clients) land in tasks
              13/14 at "mcp-servers/:id", nested under this same path. */}
          <Route
            path="mcp-servers"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.MCP_SERVER_READ]}>
                <McpServersPage />
              </RequirePermission>,
            )}
          />
          {/* MCP program D task 13: detail shell (Flows tab now; Clients/
              Connection tabs land in task 14). Same MCP_SERVER_READ gate as
              the list — write actions inside are further gated on
              MCP_SERVER_MANAGE at the component level. */}
          <Route
            path="mcp-servers/:id"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.MCP_SERVER_READ]}>
                <McpServerDetail />
              </RequirePermission>,
            )}
          />
          <Route
            path="connected-apps"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.MEMBERSHIP_MANAGE]}>
                <ConnectedAppsPage />
              </RequirePermission>,
            )}
          />
          <Route
            path="members"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.MEMBERSHIP_MANAGE]}>
                <MembersSettingsPage />
              </RequirePermission>,
            )}
          />
          <Route
            path="vault"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.MANAGE_ORG_VAULT, PermissionENUM.VIEW_ORG_VAULT_STATUS]}>
                <VaultSettingsPage />
              </RequirePermission>,
            )}
          />
          <Route
            path="tier-policy"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.PROVIDER_ALLOWLIST_MANAGE]}>
                <TierPolicyPage />
              </RequirePermission>,
            )}
          />
          <Route
            path="billing"
            element={suspended(
              <RequirePermission permissions={[PermissionENUM.BILLING_MANAGE]}>
                <BillingPage />
              </RequirePermission>,
            )}
          />
        </Route>
        <Route
          element={
            <RequirePermission permissions={[PermissionENUM.PLATFORM_ADMIN]}>
              {suspended(<Outlet />)}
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
          <Route path="/admin/community-review" element={<CommunityReviewPage />} />
          <Route path="/admin/community-review/:templateId" element={<CommunityTemplateReviewPage />} />
          <Route path="/admin/assist-config" element={<AssistConfigPage />} />
          <Route path="/admin/token-svc/*" element={<TokenSvcAdminPage />} />
          <Route path="/admin/eval/*" element={<EvalRoute />} />
          <Route path="/admin/quotes" element={<AdminQuotesListPage />} />
          <Route path="/admin/quotes/:id" element={<AdminQuoteDetailPage />} />
          <Route path="/admin/settings/pro-service-quotes" element={<ProServiceQuoteSettingsPage />} />
          <Route path="/admin/consent-notices" element={<ConsentNoticesPage />} />
        </Route>
        <Route
          element={
            <RequirePermission permissions={[PermissionENUM.PLATFORM_ADMIN]}>
              {suspended(<PlatformLayout />)}
            </RequirePermission>
          }
        >
          <Route path="/platform" element={<PlatformDashboardPage />} />
          <Route path="/platform/flows" element={<FlowsInventoryPage />} />
          <Route path="/platform/drift" element={<DriftHeatmapPage />} />
          <Route path="/platform/flow-interface-health" element={<FlowInterfaceHealthPage />} />
          <Route path="/platform/runs/failed" element={<FailedRunsPage />} />
          <Route path="/platform/runs/:flowRunId" element={<PlatformRunDetailPage />} />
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
          <Route path="/platform/unbillable-usage" element={<UnbillableUsagePage />} />
        </Route>
        {/* Full-screen platform flow viewer — mounted OUTSIDE PlatformLayout so the
            canvas (and future canvas embed) can use the full viewport. */}
        <Route
          path="/platform/flows/:orgId/:flowId"
          element={suspended(
            <RequirePermission permissions={[PermissionENUM.PLATFORM_ADMIN]}>
              <FlowReadOnlyPage />
            </RequirePermission>,
          )}
        />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Route>,
  ),
);
