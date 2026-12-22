/** A question that has its answer in the conversation cannot be answered again (web-025-01, web-025-02, web-051-01). */
import { beforeEach, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { server } from '@/mocks/server';
import { ConversationThread } from '../conversation-thread';
import { useAssistantStore } from '@/stores/assistantStore';
import { useOrgAssistStore } from '@/stores/orgAssistStore';
import { OrgConversationThread } from '@/pages/OrgAssist/OrgAssistPage';
import { AssistMessageRoleENUM, type PanelBlock, type PanelMessage } from '@/api/assist/types';

const message = (id: string, role: AssistMessageRoleENUM, ...blocks: PanelBlock[]) => ({ id, role, blocks }) as PanelMessage;
const { ASSISTANT, TOOL } = AssistMessageRoleENUM;
const confirmation = { kind: 'confirmation-required', callId: 'c', toolName: 'run_flow', summary: { title: 'Run it?', detail: '' } } as PanelBlock;
const form = { kind: 'form-prompt', callId: 'f', form: { title: 'Which channel?', fields: [{ kind: 'text', name: 'a', label: 'Channel' }] } } as unknown as PanelBlock;
const submission = (callId: string, values: object) => ({ kind: 'form-submission', callId, values }) as PanelBlock;

beforeEach(() => server.use(http.get('*', () => HttpResponse.json([]))));

function show(surface: string, messages: PanelMessage[]) {
  useAssistantStore.setState({ messages, streaming: null });
  useOrgAssistStore.setState({ messages, streaming: null });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Routes>
          <Route path="*" element={surface === 'flow' ? <ConversationThread orgId="o" flowId="f" /> : <OrgConversationThread orgId="o" loading={false} submitForm={() => Promise.resolve()} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it.each(['flow', 'org'])('%s assistant: answered questions have no buttons, open ones do', (surface) => {
  show(surface, [
    message('1', ASSISTANT, confirmation),
    message('2', TOOL, submission('c', { __confirmation: true, confirmed: true })),
    message('3', ASSISTANT, form),
    message('4', TOOL, submission('f', { a: 'x' })),
    message('5', ASSISTANT, { ...confirmation, callId: 'c2', summary: { title: 'Publish it?', detail: '' } } as PanelBlock, { ...form, callId: 'f2' } as PanelBlock),
  ]);
  expect(screen.getByText('Run it?')).toBeInTheDocument();
  expect(screen.getAllByText('Which channel?')).toHaveLength(2);
  expect(screen.getAllByText('Answered')).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: 'Confirm' })).toHaveLength(1);
  expect(screen.getAllByRole('button', { name: 'Submit' })).toHaveLength(1);
});

it('a form of which only a secret was saved can still be sent', () => {
  // svc notes each saved secret in the message of the form itself.
  show('flow', [message('1', ASSISTANT, form, submission('f', { token: 'VAR' }))]);
  expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled();
});
