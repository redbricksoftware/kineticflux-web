import type { ContentBlockRendererProps } from './types';
import { resolveCustomRenderer } from './registry';

/**
 * Dispatches a `custom` content block to the registered renderer for its
 * `rendererHint`, falling back to `UnknownHintFallback` when no renderer is
 * registered. Custom renderers register themselves via side-effect imports in
 * `renderers/index.ts`.
 */
export const CustomDispatcher: React.FC<ContentBlockRendererProps> = (props) => {
  if (props.block.type !== 'custom') return null;
  const Renderer = resolveCustomRenderer(props.block.rendererHint);
  return <Renderer {...props} />;
};
