import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router';
import { ComponentCategoryENUM, ComponentKindENUM, InputTypeENUM, PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { useAuthStore } from '@/auth/authStore';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import TemplateEditorPage from '..';

vi.mock('../hooks/useUnloadGuard', () => ({ useUnloadGuard: () => undefined })); // needs a data router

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
    http.put('*/templates/t1', async ({ request }) => { saved.push((await request.json()) as object); return HttpResponse.json({ lockVersion: 5 }); }),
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
