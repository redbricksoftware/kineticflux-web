/**
 * Integration test for the undo affordance + structured diff in ToolGroup.
 *
 * Tests render <ToolGroup> directly with a real i18n `t` function (English)
 * and a mocked useAlertStore so toast calls are observable without a real DOM
 * toast implementation.
 *
 * i18n is initialized globally by src/test/setup.ts (setupI18nForTests()),
 * so no extra init is needed here.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import i18n from 'i18next';
import type { FlowGraph } from '@kineticflux/shared-dto/runs/flow.entity';
import { ToolGroup } from '../conversation-thread';
import { AssistToolNameENUM } from '../../../api/assist/types';
import type { useAssistUndo } from '../hooks/useAssistUndo';

// ---------------------------------------------------------------------------
// Mock useAlertStore so we can spy on push() without a real alert DOM
// ---------------------------------------------------------------------------
const pushMock = vi.fn();
vi.mock('../../../stores/alertStore', () => ({
  useAlertStore: {
    getState: () => ({ push: pushMock }),
  },
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Real English `t` function bound to the assist namespace. */
function getT() {
  return i18n.getFixedT('en', 'assist');
}

type UndoHandle = ReturnType<typeof useAssistUndo>;

function makeUndoHandle(overrides: Partial<UndoHandle> = {}): UndoHandle {
  return {
    available: true,
    messageId: 'm-1',
    preGraph: undefined,
    currentGraph: undefined,
    performUndo: vi.fn().mockResolvedValue(undefined),
    isUndoing: false,
    ...overrides,
  };
}

const SINGLE_TOOL_PAIR = [
  {
    call: {
      kind: 'tool-call' as const,
      callId: 'c1',
      toolName: AssistToolNameENUM.ADD_NODE,
      args: {},
    },
    result: {
      kind: 'tool-result' as const,
      callId: 'c1',
      result: {},
    },
  },
];

/** A pre-graph with no nodes; a post-graph with one node added. */
const PRE_GRAPH: FlowGraph = { nodes: [], edges: [] };
const POST_GRAPH: FlowGraph = {
  nodes: [
    {
      id: 'n1',
      data: { label: 'Slack' },
      position: { x: 0, y: 0 },
    } as FlowGraph['nodes'][0],
  ],
  edges: [],
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ToolGroup — undo affordance', () => {
  it('renders the undo button when undo.available is true', () => {
    const t = getT();
    const undo = makeUndoHandle({ preGraph: PRE_GRAPH, currentGraph: POST_GRAPH });

    render(<ToolGroup pairs={SINGLE_TOOL_PAIR} t={t} undo={undo} />);

    expect(screen.getByTestId('assist-undo-button')).toBeTruthy();
    expect(screen.getByTestId('assist-undo-button').textContent).toBe('Undo');
  });

  it('does NOT render the undo button when undo is undefined (earlier turns)', () => {
    const t = getT();

    render(<ToolGroup pairs={SINGLE_TOOL_PAIR} t={t} />);

    expect(screen.queryByTestId('assist-undo-button')).toBeNull();
  });

  describe('diff panel — 1 node added', () => {
    it('shows the diff panel containing "1 node added"', () => {
      const t = getT();
      const undo = makeUndoHandle({ preGraph: PRE_GRAPH, currentGraph: POST_GRAPH });
      const { container } = render(<ToolGroup pairs={SINGLE_TOOL_PAIR} t={t} undo={undo} />);

      // jsdom does not hide <details> children based on the `open` attribute —
      // the diff node is always in the DOM when diff is non-null.
      const diff = container.querySelector('[data-testid="assist-undo-diff"]');
      expect(diff).toBeTruthy();
      expect(diff!.textContent).toContain('1 node added');
    });
  });

  describe('diff panel — config field values', () => {
    /** Same node id in both graphs so the node reads as CHANGED, not added. */
    function graphWithConfig(fields: Record<string, unknown>): FlowGraph {
      return {
        nodes: [
          {
            id: 'n1',
            data: { componentId: 'core.http', label: 'Http', ...fields },
            position: { x: 0, y: 0 },
          } as unknown as FlowGraph['nodes'][0],
        ],
        edges: [],
      };
    }

    it('shows that a credential changed, but not what it is', () => {
      const undo = makeUndoHandle({ preGraph: graphWithConfig({ verifyToken: 'hunter1' }), currentGraph: graphWithConfig({ verifyToken: 'hunter2' }) });
      const { container } = render(<ToolGroup pairs={SINGLE_TOOL_PAIR} t={getT()} undo={undo} />);
      expect(container).toHaveTextContent('verifyToken');
      expect(container).not.toHaveTextContent('hunter');
    });

    it('JSON-encodes object/array config values instead of rendering [object Object]', () => {
      const t = getT();
      const undo = makeUndoHandle({
        preGraph: graphWithConfig({ rows: [{ to: 'old', apiKey: 'hunter' }] }),
        currentGraph: graphWithConfig({ rows: [{ to: 'new', apiKey: 'hunter' }] }),
      });
      const { container } = render(<ToolGroup pairs={SINGLE_TOOL_PAIR} t={t} undo={undo} />);

      const diff = container.querySelector('[data-testid="assist-undo-diff"]');
      expect(diff!.textContent).not.toMatch(/\[object Object\]|hunter/);
      expect(diff!.textContent).toContain('{"to":"old"');
      expect(diff!.textContent).toContain('{"to":"new"');
    });

    it('truncates a long value so one field cannot blow out the row', () => {
      const t = getT();
      const long = 'x'.repeat(300);
      const undo = makeUndoHandle({
        preGraph: graphWithConfig({ body: '' }),
        currentGraph: graphWithConfig({ body: long }),
      });
      const { container } = render(<ToolGroup pairs={SINGLE_TOOL_PAIR} t={t} undo={undo} />);

      const diff = container.querySelector('[data-testid="assist-undo-diff"]');
      expect(diff!.textContent).not.toContain(long);
      expect(diff!.textContent).toContain(`${'x'.repeat(80)}…`);
    });
  });

  describe('clicking the undo button — success path', () => {
    it('calls performUndo and pushes a success alert with the plural copy', async () => {
      const t = getT();
      const performUndo = vi.fn().mockResolvedValue(undefined);
      const undo = makeUndoHandle({ preGraph: PRE_GRAPH, currentGraph: POST_GRAPH, performUndo });

      render(<ToolGroup pairs={SINGLE_TOOL_PAIR} t={t} undo={undo} />);

      const btn = screen.getByTestId('assist-undo-button');
      // The button is inside <summary>, so we fire a click while preventing
      // the disclosure toggle to avoid jsdom issues.
      fireEvent.click(btn);

      // Wait for the async promise to resolve
      await vi.waitFor(() => {
        expect(performUndo).toHaveBeenCalledTimes(1);
      });

      await vi.waitFor(() => {
        expect(pushMock).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: 'success',
            title: 'Reverted 1 change',
          }),
        );
      });
    });
  });

  describe('while svc is still at it', () => {
    it('sends one undo for two clicks that come before the button is rendered as disabled', async () => {
      let done!: () => void;
      const performUndo = vi.fn(() => new Promise<never>((resolve) => { done = resolve as () => void; }));
      render(<ToolGroup pairs={SINGLE_TOOL_PAIR} t={getT()} undo={makeUndoHandle({ performUndo })} />);
      const button = screen.getByTestId('assist-undo-button');
      fireEvent.click(button);
      fireEvent.click(button);
      expect(performUndo).toHaveBeenCalledTimes(1);
      done();
      await vi.waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
      fireEvent.click(button);
      expect(performUndo).toHaveBeenCalledTimes(2);
    });

    it('shows that it is working', () => {
      render(<ToolGroup pairs={SINGLE_TOOL_PAIR} t={getT()} undo={makeUndoHandle({ isUndoing: true })} />);
      const button = screen.getByTestId('assist-undo-button');
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute('aria-busy', 'true');
      expect(button).toHaveTextContent(/undoing/i);
    });

    it('says that nothing was undone when the assistant is still working', async () => {
      const performUndo = vi.fn().mockRejectedValue({ response: { status: 409, data: { code: 'turn_in_progress' } } });
      render(<ToolGroup pairs={SINGLE_TOOL_PAIR} t={getT()} undo={makeUndoHandle({ performUndo })} />);
      fireEvent.click(screen.getByTestId('assist-undo-button'));
      await vi.waitFor(() => expect(pushMock).toHaveBeenCalledWith({
        variant: 'error',
        title: 'The assistant is still working on this flow. Nothing was undone. Wait until it has finished, then try again.',
      }));
      expect(screen.getByTestId('assist-undo-button')).toBeEnabled();
    });
  });

  describe('clicking the undo button — conflict error path', () => {
    it('pushes the conflict error alert when performUndo rejects with undo_conflict', async () => {
      const t = getT();
      const conflictErr = Object.assign(new Error('Conflict'), {
        response: { data: { code: 'undo_conflict' } },
      });
      const performUndo = vi.fn().mockRejectedValue(conflictErr);
      const undo = makeUndoHandle({ preGraph: PRE_GRAPH, currentGraph: POST_GRAPH, performUndo });

      render(<ToolGroup pairs={SINGLE_TOOL_PAIR} t={t} undo={undo} />);

      fireEvent.click(screen.getByTestId('assist-undo-button'));

      await vi.waitFor(() => {
        expect(pushMock).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: 'error',
            title: 'The flow changed since — undo is no longer available.',
          }),
        );
      });
    });
  });
});
