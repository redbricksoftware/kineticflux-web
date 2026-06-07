import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import i18n from '../../i18n';
import { ToolGroup } from './conversation-thread';
import { AssistToolNameENUM } from '../../api/assist/types';

const t = i18n.getFixedT('en', 'assist');

let seq = 0;
function call(toolName: AssistToolNameENUM) {
  return { kind: 'tool-call' as const, callId: `c${seq++}`, toolName, args: {} };
}
function pairOf(toolName: AssistToolNameENUM, result?: unknown) {
  const c = call(toolName);
  return {
    call: c,
    result: result === undefined ? undefined : { kind: 'tool-result' as const, callId: c.callId, result },
  };
}

describe('ToolGroup summary label', () => {
  it('renders the rolled-up action recap on the collapsed label', () => {
    const pairs = [
      pairOf(AssistToolNameENUM.ADD_NODE, { vertexId: 'a' }),
      pairOf(AssistToolNameENUM.ADD_NODE, { vertexId: 'b' }),
      pairOf(AssistToolNameENUM.SET_FIELD_VALUE, { applied: true }),
      pairOf(AssistToolNameENUM.PUBLISH_FLOW, { versionNumber: 4 }),
    ];
    render(<ToolGroup pairs={pairs} t={t} />);
    expect(screen.getByText('Added 2 nodes · set 1 field · published v4')).toBeInTheDocument();
  });

  it('appends a failure clause and never counts the failed pair as a verb', () => {
    const pairs = [
      pairOf(AssistToolNameENUM.ADD_NODE, { vertexId: 'a' }),
      pairOf(AssistToolNameENUM.SET_FIELD_VALUE, { error: { code: 'X', message: 'nope' } }),
    ];
    render(<ToolGroup pairs={pairs} t={t} />);
    expect(screen.getByText('Added 1 node · 1 failed')).toBeInTheDocument();
  });

  it('falls back to the count label for a read-only group', () => {
    const pairs = [
      pairOf(AssistToolNameENUM.LIST_TRIGGERS, { triggers: [] }),
      pairOf(AssistToolNameENUM.GET_RUN_STATUS, { status: 'OK' }),
    ];
    render(<ToolGroup pairs={pairs} t={t} />);
    expect(screen.getByText('2 tool calls')).toBeInTheDocument();
  });

  it('falls back to the count label while pairs are still pending', () => {
    const pairs = [pairOf(AssistToolNameENUM.ADD_NODE)]; // no result yet
    render(<ToolGroup pairs={pairs} t={t} />);
    expect(screen.getByText('1 tool call')).toBeInTheDocument();
  });
});
