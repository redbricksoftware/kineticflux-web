import type { McpServerResponseDTO } from '@/api/mcp-servers';

export function sortMcpServers(servers: McpServerResponseDTO[]): McpServerResponseDTO[] {
  return [...servers].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Strips the URL scheme for compact card display. The copy button always
 * copies the full `server.canonicalUrl` — this helper is display-only.
 */
export function canonicalUrlFor(server: McpServerResponseDTO): string {
  return server.canonicalUrl.replace(/^https?:\/\//, '');
}

// Mirrors (loosely — display-preview only, the server is authoritative via
// `suggestSlug` in mcpServerManagement.service.ts) shared-dto's
// MCP_SERVER_SLUG_REGEX (`^[a-z][a-z0-9-]{1,63}$`): lowercase, collapse
// non-alphanumeric runs to a single hyphen, trim, and strip any leading
// characters that aren't a-z so the preview always starts with a letter.
export function slugPreview(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug.replace(/^[^a-z]+/, '');
}

/**
 * The RFC 9728 protected-resource-metadata discovery URL for this server —
 * see `svc/src/oauth/controllers/protectedResourceMetadata.controller.ts`
 * (`/.well-known/oauth-protected-resource/organizations/:orgId/mcp/:slug`,
 * mounted at ROOT, no Nest global prefix). Derived from `canonicalUrl`'s
 * origin rather than a separate `VITE_`-configured API base: `canonicalUrl`
 * IS `${PUBLIC_BASE_URL}/organizations/:orgId/mcp/:slug`
 * (`svc/src/oauth/oauth.config.ts` `canonicalServerUrl`), so its origin is
 * exactly the RS's public base — the same host the well-known path is
 * mounted on.
 */
export function prmUrlFor(server: McpServerResponseDTO): string {
  const origin = new URL(server.canonicalUrl).origin;
  return `${origin}/.well-known/oauth-protected-resource/organizations/${server.organizationId}/mcp/${server.slug}`;
}

/** The command takes a name before the address; the slug is a valid one. (006-02) */
export function claudeCodeCommandFor(server: McpServerResponseDTO): string {
  return `claude mcp add --transport http ${server.slug} ${server.canonicalUrl}`;
}
