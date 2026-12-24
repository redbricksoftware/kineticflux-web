import { beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { onlineManager } from '@tanstack/react-query';
import { Route, Routes } from 'react-router';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM, PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { RefusedBanner } from '@/components/ui/unsaved-work';
import { useBeforeUnloadGuard } from '@/hooks/useUnsavedChangesGuard';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import TemplateEditorPage from '..';

// Without its question to the router, which needs a data router.
vi.mock('../hooks/useUnloadGuard', () => ({ useUnloadGuard: (dirty: boolean) => useBeforeUnloadGuard(dirty, '') }));

// React Flow reads the zoom from it when a step changes size; jsdom does not have it.
vi.stubGlobal('DOMMatrixReadOnly', class { m22 = 1; });

const manifest = {
  componentId: 'test.mail', vendor: 'test', name: 'mail', displayName: 'Send a mail', description: '', icon: 'Mail', category: ComponentCategoryENUM.LOGIC,
  kind: ComponentKindENUM.ACTION, version: 1, changelog: [], outputs: [{ type: InputTypeENUM.HANDLE, name: 'sent', displayName: 'Sent', handleType: 'json' }],
  inputs: [{ type: InputTypeENUM.STRING, name: 'subject', displayName: 'Subject', required: true }],
};
const template = {
  templateId: 't1', name: 'Welcome', description: 'Greets', icon: null, gradient: null, scope: 'PLATFORM', organizationId: null, categories: [], lockVersion: 4,
  aiSummary: 'Sends a greeting', aiUsageNotes: 'Ask for the name first',
  nodes: [{ id: 'n1', type: 'component', position: { x: 0, y: 0 }, data: { componentId: 'test.mail', subject: 'Hi' } }], edges: [],
};
const saved: object[] = [];

beforeEach(() => {
  saved.length = 0;
  // A platform administrator who belongs to no organization (web-910-13).
  useAuthStore.setState({ userPermissions: [{ organizationId: null, permissions: [PermissionENUM.PLATFORM_ADMIN] }] });
  server.use(
    http.get('*/templates/t1', () => HttpResponse.json(template)),
    http.put('*/templates/t1', async ({ request }) => { saved.push((await request.json()) as object); return HttpResponse.json({ ...template, lockVersion: 5, nodes: [] }); }),
    http.get('*/admin/components', () => HttpResponse.json([manifest])),
    http.get('*/organizations', () => HttpResponse.json({ items: [] })),
  );
});

// The real steps, which the other test of this page leaves out (web-034-01, web-034-02).
it('shows the steps with their inputs, and saves an edit together with the texts for the AI', async () => {
  renderWithProviders(
    <Routes><Route path="/admin/templates/:templateId/edit" element={<TemplateEditorPage />} /></Routes>,
    { initialEntries: ['/admin/templates/t1/edit'] },
  );
  // React Flow hides a step until it is measured, which jsdom cannot do.
  expect(await screen.findByText('Send a mail')).toBeInTheDocument();
  fireEvent.change(screen.getByDisplayValue('Hi'), { target: { value: 'Welcome!' } });
  expect(await screen.findByDisplayValue('Welcome!')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^save/i }));
  await waitFor(() => expect(saved).toHaveLength(1));
  expect(saved[0]).toMatchObject({
    lockVersion: 4, aiSummary: 'Sends a greeting', aiUsageNotes: 'Ask for the name first',
    graph: { nodes: [{ id: 'n1', data: { subject: 'Welcome!' } }] },
  });
});

it('is not unsaved because an empty choice got its default (D131)', async () => {
  const choice = { type: InputTypeENUM.DROPDOWN, name: 'format', displayName: 'Format', options: ['HTML', 'TEXT'], value: 'HTML' };
  server.use(
    http.get('*/admin/components', () => HttpResponse.json([{ ...manifest, inputs: [...manifest.inputs, choice] }])),
    http.get('*/templates/t1', () => HttpResponse.json({ ...template, nodes: [{ ...template.nodes[0], data: { componentId: 'test.mail', subject: 'Hi', format: '' } }] })),
  );
  renderWithProviders(
    <Routes><Route path="/admin/templates/:templateId/edit" element={<TemplateEditorPage />} /></Routes>,
    { initialEntries: ['/admin/templates/t1/edit'] },
  );
  const format = await screen.findByDisplayValue('HTML');
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  fireEvent.change(format, { target: { value: 'TEXT' } });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
});

it('shows which step an input is fed from (web-908-06)', async () => {
  const [step] = template.nodes;
  server.use(http.get('*/templates/t1', () => HttpResponse.json({
    ...template,
    nodes: [step, { ...step, id: 'n2' }],
    edges: [{ id: 'e', source: 'n1', sourceHandle: 'sent', target: 'n2', targetHandle: 'subject' }],
  })));
  renderWithProviders(
    <Routes><Route path="/admin/templates/:templateId/edit" element={<TemplateEditorPage />} /></Routes>,
    { initialEntries: ['/admin/templates/t1/edit'] },
  );
  expect(await screen.findByText(/from Send a mail\.sent/i)).toBeInTheDocument();
  expect(screen.getAllByDisplayValue('Hi')).toHaveLength(1);
});

/** The network goes and comes back: React Query then asks again for what is stale. */
async function reconnect() {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 60_000 });
  await act(async () => {
    onlineManager.setOnline(false);
    onlineManager.setOnline(true);
    await Promise.resolve();
  });
  vi.useRealTimers();
}

it('keeps unsaved edits when the template was saved by someone else meanwhile, and their version (web-034-03, web-063-12)', async () => {
  let asked = 0;
  let current: object = template;
  server.use(http.get('*/templates/t1', () => { asked += 1; return HttpResponse.json(current); }));
  renderWithProviders(
    <Routes><Route path="/admin/templates/:templateId/edit" element={<TemplateEditorPage />} /></Routes>,
    { initialEntries: ['/admin/templates/t1/edit'] },
  );
  fireEvent.change(await screen.findByDisplayValue('Hi'), { target: { value: 'Mine' } });
  current = { ...template, lockVersion: 5, nodes: [{ ...template.nodes[0], data: { componentId: 'test.mail', subject: 'Theirs' } }] };
  await reconnect();
  await waitFor(() => expect(asked).toBe(2));
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(screen.getByDisplayValue('Mine')).toBeInTheDocument();

  // Saved as based on the version from before, which svc refuses.
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^save/i }));
  await waitFor(() => expect(saved).toHaveLength(1));
  expect(saved[0]).toMatchObject({ lockVersion: 4, graph: { nodes: [{ data: { subject: 'Mine' } }] } });
  // After a save it shows what svc has stored.
  await waitFor(() => expect(screen.queryByDisplayValue('Mine')).not.toBeInTheDocument());
});

it('shows a newer version when nothing is edited', async () => {
  let current: object = template;
  server.use(http.get('*/templates/t1', () => HttpResponse.json(current)));
  renderWithProviders(
    <Routes><Route path="/admin/templates/:templateId/edit" element={<TemplateEditorPage />} /></Routes>,
    { initialEntries: ['/admin/templates/t1/edit'] },
  );
  expect(await screen.findByDisplayValue('Hi')).toBeInTheDocument();
  current = { ...template, lockVersion: 5, nodes: [{ ...template.nodes[0], data: { componentId: 'test.mail', subject: 'Theirs' } }] };
  await reconnect();
  expect(await screen.findByDisplayValue('Theirs')).toBeInTheDocument();
});

it.each([[true, 403], [true, 404], [false, 403]])('after a refusal, with unsaved changes %s, after a %i (web-924-05)', async (hasEdits, status) => {
  const { queryClient } = renderWithProviders(
    <><RefusedBanner /><Routes><Route path="/admin/templates/:templateId/edit" element={<TemplateEditorPage />} /></Routes></>,
    { initialEntries: ['/admin/templates/t1/edit'] },
  );
  const input = await screen.findByDisplayValue('Hi');
  if (hasEdits) fireEvent.change(input, { target: { value: 'Welcome!' } });
  server.use(http.get('*/templates/t1', () => new HttpResponse(null, { status })));
  await act(() => queryClient.refetchQueries());

  if (!hasEdits) {
    expect(await screen.findByText(/You may not see this/)).toBeInTheDocument();
    expect(screen.queryByDisplayValue('Hi')).not.toBeInTheDocument();
    return;
  }
  expect(await screen.findByText(/What is on the screen stays.*nothing on this page can be saved/)).toBeInTheDocument();
  expect(screen.getByDisplayValue('Welcome!')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  server.use(http.get('*/templates/t1', () => HttpResponse.json(template)));
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
  expect(screen.getByDisplayValue('Welcome!')).toBeInTheDocument();
});
