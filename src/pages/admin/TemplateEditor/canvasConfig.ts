/**
 * Module-scope canvas configuration for the TemplateEditor.
 * Kept in its own module so tests can mock it without importing the full
 * ComponentNode sub-tree (which transitively loads the DataMapper, pino, etc.).
 */
import { COMPONENT_NODE_TYPE } from '@kineticflux/shared-dto/dist/components/component-node.dto';
import { ComponentNode } from '@/pages/FlowsCanvasPage/nodes/ComponentNode';

// Module-scope: prevents xyflow from remounting node renderers on each render
export const nodeTypes = { [COMPONENT_NODE_TYPE]: ComponentNode } as const;

export const defaultEdgeOptions = { type: 'default' } as const;
