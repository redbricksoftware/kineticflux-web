import { useParams } from 'react-router';
import { useActiveOrgId } from '@/auth/useActiveOrgId';

/**
 * Resolves the (orgId, flowId) tuple required by every Assist API call.
 *
 * - `flowId` comes from the route param `:id` on `/flows/:id` (see
 *   `app/routes.tsx`). The current route shape predates the `/organizations/:orgId/...`
 *   nesting that CLAUDE.md describes, so the route name is `id` and not
 *   `flowId`.
 * - `orgId` comes from `useActiveOrgId()`, which prefers a `:orgId` URL param
 *   when present and otherwise resolves to the user's primary membership for
 *   org-scoped routes (`/flows[/:id]`).
 *
 * Throws if either is missing, because every AssistantPanel render path is
 * mounted inside a flow page where both must be resolvable.
 */
export function useAssistContext(): { orgId: string; flowId: string } {
  const { id } = useParams<{ id: string }>();
  const orgId = useActiveOrgId();
  if (!orgId || !id) {
    throw new Error('AssistantPanel mounted without resolvable orgId / flowId');
  }
  return { orgId, flowId: id };
}
