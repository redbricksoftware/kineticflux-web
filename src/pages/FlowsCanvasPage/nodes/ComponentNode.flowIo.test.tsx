/**
 * Tests for per-instance handles on FlowInputTrigger and FlowReturn nodes.
 * These two node types declare their handles dynamically in node.data
 * (not in the static manifest), so they need special rendering branches.
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import type * as XyFlow from '@xyflow/react';
import { ReactFlowProvider } from '@xyflow/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import type { ReactNode } from 'react';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM } from '@kineticflux/shared-dto/enums/index';
import type { ComponentManifestDTO } from '@kineticflux/shared-dto/components/component.dto';
import { ComponentNode } from './ComponentNode';
import { TooltipProvider } from '@/components/ui/tooltip';

// ── Manifests ─────────────────────────────────────────────────────────────────
// FlowInputTrigger: static manifest has no outputs (handles come from __inputs)
const flowInputTriggerManifest: ComponentManifestDTO = {
  componentId: 'generic.flow_input_trigger',
  vendor: 'generic',
  name: 'flow_input_trigger',
  displayName: 'Flow Input',
  description: 'Start a subflow',
  icon: 'play',
  category: ComponentCategoryENUM.TRIGGER,
  kind: ComponentKindENUM.ACTION,
  version: 1,
  changelog: [],
  inputs: [],
  outputs: [],
};

// FlowReturn: static manifest has no inputs (handles come from __fields)
const flowReturnManifest: ComponentManifestDTO = {
  componentId: 'core.flow_return',
  vendor: 'core',
  name: 'flow_return',
  displayName: 'Flow Return',
  description: 'Return values from a subflow',
  icon: 'corner-down-left',
  category: ComponentCategoryENUM.INPUT_OUTPUT,
  kind: ComponentKindENUM.ACTION,
  version: 1,
  changelog: [],
  inputs: [],
  outputs: [],
};

// A normal component used to verify the normal path is unchanged
const normalManifest: ComponentManifestDTO = {
  componentId: 'test.normal',
  vendor: 'test',
  name: 'normal',
  displayName: 'Normal Component',
  description: '',
  icon: 'plug',
  category: ComponentCategoryENUM.CONNECTOR,
  kind: ComponentKindENUM.ACTION,
  version: 1,
  changelog: [],
  inputs: [
    { type: InputTypeENUM.STRING, name: 'url', displayName: 'URL' },
  ],
  outputs: [
    { type: 'HANDLE', name: 'result', displayName: 'Result', handleType: 'data' },
  ],
};

const allManifests = [flowInputTriggerManifest, flowReturnManifest, normalManifest];
const manifestMap = new Map(allManifests.map((m) => [m.componentId, m]));

const remeasure = vi.hoisted(() => vi.fn());
vi.mock('@xyflow/react', async (importOriginal) => ({ ...(await importOriginal<typeof XyFlow>()), useUpdateNodeInternals: () => remeasure }));

vi.mock('./TranslatedManifestsContext', () => ({
  useInUserLanguage: (manifests: unknown) => manifests,
  useTranslatedManifestCtx: (id: string) => allManifests.find((m) => m.componentId === id),
  useTranslatedManifestsCtx: () => manifestMap,
}));

vi.mock('@/auth/authStore', () => ({
  useAuthStore: (sel: (s: {
    userPermissions: { organizationId: string | null }[];
    hasPermission: (orgId: string | null, perm: string) => boolean;
  }) => unknown) =>
    sel({
      userPermissions: [{ organizationId: 'org-1' }],
      hasPermission: () => true,
    }),
}));

vi.mock('@/api/flows/useFlowComponentDrift', () => ({
  useFlowComponentDrift: vi.fn(() => ({
    data: {
      draft: { flowVersionId: 'fv', computedAt: 'now', drift: [] as unknown[] },
      published: { flowVersionId: null, computedAt: 'now', drift: [] as unknown[] },
    },
    isSuccess: true,
  })),
}));

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient();
  return (
    <MemoryRouter>
      <QueryClientProvider client={qc}>
        <TooltipProvider delayDuration={0}>
          <ReactFlowProvider>{children}</ReactFlowProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </MemoryRouter>
  );
}

const baseProps = {
  id: 'n1', selected: false, dragging: false, isConnectable: true, zIndex: 0,
  type: 'component', positionAbsoluteX: 0, positionAbsoluteY: 0,
  width: undefined, height: undefined, draggable: true, deletable: true, selectable: true,
} as const;

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('ComponentNode — FlowInputTrigger per-instance source handles', () => {
  it('renders one source handle per __inputs field', () => {
    const { container } = render(
      <ComponentNode
        {...baseProps}
        data={{
          componentId: 'generic.flow_input_trigger',
          __inputs: [
            { name: 'name', type: 'STRING', required: true },
            { name: 'count', type: 'NUMBER', required: true },
          ],
        }}
      />,
      { wrapper },
    );

    const handles = container.querySelectorAll('.react-flow__handle');
    // Expect exactly 2 handles — one source per field (no target handles because
    // the static manifest has no inputs)
    expect(handles).toHaveLength(2);

    // Both must be source handles (data-handletype="source" set by xyflow)
    const sourceHandles = container.querySelectorAll('.react-flow__handle-right');
    expect(sourceHandles).toHaveLength(2);

    // Verify the handle ids match field names
    const handleIds = Array.from(handles).map((h) => h.getAttribute('data-handleid'));
    expect(handleIds).toContain('name');
    expect(handleIds).toContain('count');
  });

  it('renders no handles when __inputs is empty', () => {
    const { container } = render(
      <ComponentNode
        {...baseProps}
        data={{
          componentId: 'generic.flow_input_trigger',
          __inputs: [],
        }}
      />,
      { wrapper },
    );

    const handles = container.querySelectorAll('.react-flow__handle');
    expect(handles).toHaveLength(0);
  });

  it('renders no handles when __inputs is absent', () => {
    const { container } = render(
      <ComponentNode
        {...baseProps}
        data={{ componentId: 'generic.flow_input_trigger' }}
      />,
      { wrapper },
    );

    const handles = container.querySelectorAll('.react-flow__handle');
    expect(handles).toHaveLength(0);
  });
});

describe('ComponentNode — FlowReturn per-instance target handles', () => {
  it('renders one target handle per __fields field', () => {
    const { container } = render(
      <ComponentNode
        {...baseProps}
        data={{
          componentId: 'core.flow_return',
          __fields: [
            { name: 'greeting', type: 'STRING', required: true },
          ],
        }}
      />,
      { wrapper },
    );

    const handles = container.querySelectorAll('.react-flow__handle');
    // Expect exactly 1 handle — one target per field
    expect(handles).toHaveLength(1);

    // Must be a target handle (left side)
    const targetHandles = container.querySelectorAll('.react-flow__handle-left');
    expect(targetHandles).toHaveLength(1);

    // Handle id must match field name
    const handleId = handles[0]?.getAttribute('data-handleid');
    expect(handleId).toBe('greeting');
  });

  it('renders multiple target handles for multiple __fields', () => {
    const { container } = render(
      <ComponentNode
        {...baseProps}
        data={{
          componentId: 'core.flow_return',
          __fields: [
            { name: 'result', type: 'STRING', required: true },
            { name: 'status', type: 'NUMBER', required: false },
          ],
        }}
      />,
      { wrapper },
    );

    const handles = container.querySelectorAll('.react-flow__handle');
    expect(handles).toHaveLength(2);

    const handleIds = Array.from(handles).map((h) => h.getAttribute('data-handleid'));
    expect(handleIds).toContain('result');
    expect(handleIds).toContain('status');
  });

  it('renders no handles when __fields is empty', () => {
    const { container } = render(
      <ComponentNode
        {...baseProps}
        data={{
          componentId: 'core.flow_return',
          __fields: [],
        }}
      />,
      { wrapper },
    );

    const handles = container.querySelectorAll('.react-flow__handle');
    expect(handles).toHaveLength(0);
  });
});

describe('ComponentNode — normal components unaffected by flow-io branches', () => {
  it('normal component still renders manifest-based handles (unchanged path)', () => {
    const { container } = render(
      <ComponentNode
        {...baseProps}
        data={{ componentId: 'test.normal' }}
      />,
      { wrapper },
    );

    const handles = container.querySelectorAll('.react-flow__handle');
    // 1 target (url input) + 1 source (result output)
    expect(handles).toHaveLength(2);
  });
});

describe('ComponentNode — handle dedupe for bad data shapes', () => {
  it('dedupes duplicate __inputs names and drops empty names', () => {
    const { container } = render(
      <ComponentNode
        {...baseProps}
        data={{
          componentId: 'generic.flow_input_trigger',
          __inputs: [
            { name: 'a', type: 'STRING', required: false },
            { name: 'a', type: 'STRING', required: false }, // duplicate — should be dropped
            { name: '', type: 'STRING', required: false },  // empty — should be dropped
          ],
        }}
      />,
      { wrapper },
    );

    const handles = container.querySelectorAll('.react-flow__handle');
    // Only 1 unique non-empty name: 'a'
    expect(handles).toHaveLength(1);
    expect(handles[0]?.getAttribute('data-handleid')).toBe('a');
  });

  it('dedupes duplicate __fields names and drops empty names for FlowReturn', () => {
    const { container } = render(
      <ComponentNode
        {...baseProps}
        data={{
          componentId: 'core.flow_return',
          __fields: [
            { name: 'x', type: 'STRING', required: false },
            { name: 'x', type: 'STRING', required: false }, // duplicate — dropped
            { name: '', type: 'STRING', required: false },  // empty — dropped
          ],
        }}
      />,
      { wrapper },
    );

    const handles = container.querySelectorAll('.react-flow__handle');
    // Only 1 unique non-empty name: 'x'
    expect(handles).toHaveLength(1);
    expect(handles[0]?.getAttribute('data-handleid')).toBe('x');
  });
});

it.each([
  ['generic.flow_input_trigger', '__inputs'],
  ['core.flow_return', '__fields'],
])('has xyflow measure the handles of %s again when a field is added (web-043-05)', (componentId, key) => {
  const show = (names: string[], label = '') => <ComponentNode {...baseProps} data={{ componentId, label, [key]: names.map((name) => ({ name, type: 'STRING', required: false })) }} />;
  const { rerender } = render(show(['a']), { wrapper });
  remeasure.mockClear();
  rerender(show(['a'], 'renamed'));
  expect(remeasure).not.toHaveBeenCalled();
  rerender(show(['a', 'b']));
  expect(remeasure).toHaveBeenCalledExactlyOnceWith('n1');
});
