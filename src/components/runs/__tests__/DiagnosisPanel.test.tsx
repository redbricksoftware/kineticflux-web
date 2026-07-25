import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as ReactRouter from 'react-router';
import { FlowDiagnosisStatusENUM } from '@kineticflux/shared-dto/enums/flowDiagnosis.enum';
import { renderWithProviders } from '@/test/renderWithProviders';
import { useAssistantStore } from '@/stores/assistantStore';
import { DiagnosisPanel } from '../DiagnosisPanel';

const mockNavigate = vi.fn();
vi.mock('react-router', async () => {
  const actual = await vi.importActual<typeof ReactRouter>('react-router');
  return { ...actual, useNavigate: () => mockNavigate };
});

interface MockDiagnosisResult {
  data: unknown;
  isLoading: boolean;
}

let queryResult: MockDiagnosisResult = { data: undefined, isLoading: true };
const useRunDiagnosisMock = vi.fn((_orgId: string, _flowRunId: string): MockDiagnosisResult => queryResult);
vi.mock('@/api/runs/useRunDiagnosis', () => ({
  useRunDiagnosis: (orgId: string, flowRunId: string) => useRunDiagnosisMock(orgId, flowRunId),
}));

function makeDiagnosis(overrides: Record<string, unknown> = {}) {
  return {
    diagnosisId: 'd1',
    organizationId: 'org1',
    flowId: 'flow1',
    flowRunId: 'run1',
    flowVersionId: null,
    errorSignature: 'sig',
    status: FlowDiagnosisStatusENUM.COMPLETED,
    failReason: null,
    summary: 'The HTTP step failed due to a timeout.',
    markdown: '# Diagnosis\n\nThe **HTTP step** failed due to a timeout.',
    model: 'claude-opus-4-8',
    inputTokens: '100',
    outputTokens: '200',
    costUsd: '0.01',
    standardFields: { createdDate: new Date('2026-07-24T12:00:00Z') },
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  queryResult = { data: undefined, isLoading: true };
  useAssistantStore.setState({
    layoutMode: 'closed',
    composerDraft: '',
    composerAutoSend: false,
  });
});

describe('DiagnosisPanel', () => {
  it('renders nothing while loading', () => {
    queryResult = { data: undefined, isLoading: true };
    const { container } = renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when the diagnosis query resolves to null (404)', () => {
    queryResult = { data: null, isLoading: false };
    const { container } = renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders markdown + model/timestamp for an OWN diagnosis', () => {
    queryResult = { data: { relation: 'OWN', diagnosis: makeDiagnosis() }, isLoading: false };
    renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

    expect(screen.getByText('claude-opus-4-8')).toBeInTheDocument();
    // Markdown was rendered (bold text became a real <strong> element, not literal asterisks).
    const strong = screen.getByText('HTTP step');
    expect(strong.tagName).toBe('STRONG');
    // The "from an earlier failure" note is OWN-only — must NOT appear here.
    expect(screen.queryByRole('link', { name: /view original run/i })).not.toBeInTheDocument();
  });

  it('renders the "from an earlier identical failure" note + link for LATEST_FOR_FLOW', () => {
    queryResult = {
      data: { relation: 'LATEST_FOR_FLOW', diagnosis: makeDiagnosis({ flowRunId: 'earlier-run-1' }) },
      isLoading: false,
    };
    renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

    expect(screen.getByText(/earlier, identical failure/i)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /view original run/i });
    expect(link).toHaveAttribute('href', '/organizations/org1/runs/earlier-run-1/inspect');
  });

  it.each([
    [FlowDiagnosisStatusENUM.PENDING, /queued/i],
    [FlowDiagnosisStatusENUM.RUNNING, /diagnosing/i],
    [FlowDiagnosisStatusENUM.FAILED, /could not be generated/i],
  ])('renders a muted one-liner for %s status (no markdown, no Open in Assist)', (status, expected) => {
    queryResult = { data: { relation: 'OWN', diagnosis: makeDiagnosis({ status }) }, isLoading: false };
    renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

    expect(screen.getByText(expected)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /open in assist/i })).not.toBeInTheDocument();
  });

  it('"Open in Assist" sets composerDraft to a string containing the diagnosis markdown, opens the panel, and never touches composerAutoSend', async () => {
    queryResult = { data: { relation: 'OWN', diagnosis: makeDiagnosis() }, isLoading: false };
    renderWithProviders(<DiagnosisPanel orgId="org1" flowRunId="run1" />);

    await userEvent.click(screen.getByRole('button', { name: /open in assist/i }));

    await waitFor(() => {
      const state = useAssistantStore.getState();
      expect(state.layoutMode).toBe('panel');
      expect(state.composerDraft).toContain('The **HTTP step** failed due to a timeout.');
      expect(state.composerAutoSend).toBe(false);
    });
  });
});
