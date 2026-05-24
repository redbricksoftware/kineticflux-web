import type { ContentBlock } from '@kineticflux/shared-dto/dist/runs/runEvent.dto';

export type ContentBlockRendererProps = { block: ContentBlock; vertexId: string; ts: string };
export type ContentBlockRenderer = React.FC<ContentBlockRendererProps>;
