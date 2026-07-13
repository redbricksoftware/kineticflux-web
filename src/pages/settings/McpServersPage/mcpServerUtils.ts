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
