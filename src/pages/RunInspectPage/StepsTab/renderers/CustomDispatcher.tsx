import { createElement } from 'react';
import type { ContentBlockRendererProps } from './types';
import { resolveCustomRenderer } from './registry';

/**
 * Dispatches a `custom` content block to the registered renderer for its
 * `rendererHint`, falling back to `UnknownHintFallback` when no renderer is
 * registered. Custom renderers register themselves via side-effect imports in
 * `renderers/index.ts`.
 *
 * Uses React.createElement instead of JSX <Renderer /> to avoid the
 * react-hooks/static-components lint error: resolveCustomRenderer returns a
 * component reference looked up from an open Map, which the linter cannot
 * statically prove is stable across renders (unlike the closed FIRST_CLASS
 * record used in StepsTab). createElement is the explicit signal that this
 * is intentional registry-dispatch, not accidental component creation.
 */
export const CustomDispatcher: React.FC<ContentBlockRendererProps> = (props) => {
  if (props.block.type !== 'custom') return null;
  const Renderer = resolveCustomRenderer(props.block.rendererHint);
  return createElement(Renderer, props);
};
