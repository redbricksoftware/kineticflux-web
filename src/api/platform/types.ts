/**
 * Shared cursor-pagination envelope returned by all /platform/* list endpoints.
 */
export interface CursorPage<T> {
  items: T[];
  nextCursor: string | null;
}

// Re-export PlatformAuditLogDTO from the shared-dto subpath (per CLAUDE.md import
// discipline — never the root barrel, which loads NestJS in the browser).
export type { PlatformAuditLogDTO } from '@kineticflux/shared-dto/dist/platform/platformAuditLog.dto';
