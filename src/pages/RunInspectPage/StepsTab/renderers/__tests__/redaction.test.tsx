import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { ContentBlock } from '@kineticflux/shared-dto/runs/runEvent.dto';
import { ToolResultRenderer } from '../ToolResultRenderer';
import { ToolUseRenderer } from '../ToolUseRenderer';
import { TextDeltaRenderer } from '../TextDeltaRenderer';
import { UnknownTypeFallback, UnknownHintFallback } from '../UnknownFallback';
import { ErrorRenderer } from '../ErrorRenderer';

// WEB-SEC-005 + WEB-SEC-019 — client-side defense-in-depth redaction. svc is
// the authoritative redactor; these tests prove the web-side belt-and-
// suspenders net masks obviously-secret-shaped content before it ever
// reaches the DOM (or a clipboard copy), independent of what svc sent.

const ANTHROPIC_KEY = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789';
// SHA-256/docker-digest-class and git-SHA-class pure-hex fixtures — the
// local hex-digest exemption (redactRunOutput.ts) must NOT flag these on the
// value-shape pass that StepsTab tool-block renderers retain.
const HEX_64 = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const HEX_40 = '0123456789abcdef0123456789abcdef01234567';

describe('ToolResultRenderer — client-side redaction (WEB-SEC-019 DiD)', () => {
  it('redacts a sensitive-keyed field in block.output', () => {
    render(
      <ToolResultRenderer
        block={{ type: 'tool-result', toolCallId: 't1', output: { apiKey: 'sk_live_x', ok: true } }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.getByText(/"apiKey": "\[redacted\]"/)).toBeInTheDocument();
    expect(screen.queryByText(/sk_live_x/)).not.toBeInTheDocument();
  });

  it('redacts a secret-shaped VALUE under a non-suspicious key in block.output', () => {
    render(
      <ToolResultRenderer
        block={{ type: 'tool-result', toolCallId: 't1', output: { config: ANTHROPIC_KEY } }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.queryByText(new RegExp(ANTHROPIC_KEY))).not.toBeInTheDocument();
    expect(screen.getByText(/\[redacted\]/)).toBeInTheDocument();
  });

  it('renders ordinary output untouched', () => {
    render(
      <ToolResultRenderer
        block={{ type: 'tool-result', toolCallId: 't1', output: { rows: 3, status: 'ok' } }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.getByText(/"rows": 3/)).toBeInTheDocument();
  });

  it('does NOT redact a hex-digest-class value under a non-suspicious key (local hex exemption)', () => {
    render(
      <ToolResultRenderer
        block={{ type: 'tool-result', toolCallId: 't1', output: { digest: HEX_64 } }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.getByText(new RegExp(HEX_64))).toBeInTheDocument();
    expect(screen.queryByText(/\[redacted\]/)).not.toBeInTheDocument();
  });
});

describe('ToolUseRenderer — client-side redaction (WEB-SEC-019 DiD)', () => {
  it('redacts a sensitive-keyed field in block.toolInput', () => {
    render(
      <ToolUseRenderer
        block={{
          type: 'tool-use',
          toolCallId: 't1',
          toolName: 'send_email',
          toolInput: { token: 'shh-secret', to: 'a@b.com' },
        }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.getByText(/"token": "\[redacted\]"/)).toBeInTheDocument();
    expect(screen.queryByText(/shh-secret/)).not.toBeInTheDocument();
  });

  it('does NOT redact a git-SHA-class value under a non-suspicious key (local hex exemption)', () => {
    render(
      <ToolUseRenderer
        block={{ type: 'tool-use', toolCallId: 't1', toolName: 'checkout', toolInput: { commitSha: HEX_40 } }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.getByText(new RegExp(HEX_40))).toBeInTheDocument();
    expect(screen.queryByText(/\[redacted\]/)).not.toBeInTheDocument();
  });
});

describe('TextDeltaRenderer — client-side redaction (WEB-SEC-019 DiD)', () => {
  it('masks a secret-shaped token embedded in the streamed text', () => {
    render(
      <TextDeltaRenderer
        block={{ type: 'text-delta', text: `Using ${ANTHROPIC_KEY} to authenticate.` }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.queryByText(new RegExp(ANTHROPIC_KEY))).not.toBeInTheDocument();
    expect(screen.getByText(/\[redacted\]/)).toBeInTheDocument();
  });

  it('renders ordinary streamed text untouched', () => {
    render(
      <TextDeltaRenderer
        block={{ type: 'text-delta', text: 'The flow completed successfully.' }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.getByText('The flow completed successfully.')).toBeInTheDocument();
  });

  it('masks a key embedded mid-string inside a URL query param (substring pass, not per-token)', () => {
    render(
      <TextDeltaRenderer
        block={{
          type: 'text-delta',
          text: `Calling https://api.example.com/callback?api_key=${ANTHROPIC_KEY}&state=xyz now.`,
        }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.queryByText(new RegExp(ANTHROPIC_KEY))).not.toBeInTheDocument();
    expect(screen.getByText(/\[redacted\]/)).toBeInTheDocument();
    expect(screen.getByText(/&state=xyz now\./)).toBeInTheDocument();
  });
});

describe('UnknownFallback renderers — client-side redaction (WEB-SEC-019 DiD)', () => {
  it('UnknownTypeFallback redacts the raw block dump', () => {
    render(
      <UnknownTypeFallback
        block={{ type: 'weird-type', apiKey: 'sk_live_x' } as unknown as ContentBlock}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.getByText(/"apiKey": "\[redacted\]"/)).toBeInTheDocument();
    expect(screen.queryByText(/sk_live_x/)).not.toBeInTheDocument();
  });

  it('UnknownHintFallback redacts the displayed payload AND the copied JSON', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    render(
      <UnknownHintFallback
        block={{ type: 'custom', rendererHint: 'memory/x', payload: { apiKey: 'sk_live_x', count: 3 } }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );

    expect(screen.getByText(/"apiKey": "\[redacted\]"/)).toBeInTheDocument();
    expect(screen.queryByText(/sk_live_x/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /copy json/i }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('[redacted]'));
    expect(writeText).not.toHaveBeenCalledWith(expect.stringContaining('sk_live_x'));
  });

  it('UnknownHintFallback does NOT redact a hex-digest-class value (local hex exemption)', () => {
    render(
      <UnknownHintFallback
        block={{ type: 'custom', rendererHint: 'memory/x', payload: { digest: HEX_64 } }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.getByText(new RegExp(HEX_64))).toBeInTheDocument();
    expect(screen.queryByText(/\[redacted\]/)).not.toBeInTheDocument();
  });
});

// W4.4 review #35 — the b779e5dd pass wired every JSON.stringify site but left
// ErrorRenderer's `block.message` raw. A failing connector's error text is a
// prime place for an echoed Authorization value or a key-bearing URL to land.
describe('ErrorRenderer — client-side redaction (W4.4 review #35)', () => {
  it('redacts a secret embedded in the error message', () => {
    render(
      <ErrorRenderer
        block={{
          type: 'error',
          reason: 'tool-error',
          message: `Upstream rejected Authorization: Bearer ${ANTHROPIC_KEY}`,
        }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.queryByText(new RegExp(ANTHROPIC_KEY))).not.toBeInTheDocument();
    expect(screen.getByText(/\[redacted\]/)).toBeInTheDocument();
  });

  it('leaves an ordinary error message untouched', () => {
    render(
      <ErrorRenderer
        block={{ type: 'error', reason: 'tool-error', message: 'Connection reset by peer' }}
        vertexId="v1"
        ts="2026-01-01T00:00:00.000Z"
      />,
    );
    expect(screen.getByText('Connection reset by peer')).toBeInTheDocument();
  });
});
