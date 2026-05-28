import type { ContentBlock } from '@kineticflux/shared-dto/runs/runEvent.dto';

export type ContentBlockRendererProps = { block: ContentBlock; vertexId: string; ts: string };
export type ContentBlockRenderer = React.FC<ContentBlockRendererProps>;
