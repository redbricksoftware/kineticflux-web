/**
 * Local type definitions for Flow Versioning (Phase 1+).
 * These mirror the shapes in shared-dto/src/runs/flowVersion.entity.ts
 * and are used until the shared-dto package is rebuilt and pushed.
 *
 * Once @kineticflux/shared-dto is updated in node_modules, import from:
 *   import type { FlowVersionRowDTO, FlowVersionDetailDTO } from
 *     '@kineticflux/shared-dto/dist/runs/flowVersion.entity';
 */
import type { FlowGraph } from '@kineticflux/shared-dto/dist/runs/flow.entity';

export interface FlowVersionRowDTO {
  flowVersionId: string;
  flowId: string;
  organizationId: string;
  versionNumber: number;
  publishedAt: Date | null;
  createdByUserId: string;
  createdAt: Date | null;
}

export interface FlowVersionDetailDTO extends FlowVersionRowDTO {
  data: FlowGraph;
}

/**
 * FLOW_PUBLISH permission string value.
 * The installed shared-dto package doesn't yet include this in its PermissionENUM.
 * Use this literal type until the package is updated.
 */
export const FLOW_PUBLISH = 'FLOW_PUBLISH' as const;
export type FlowPublishPermission = typeof FLOW_PUBLISH;
