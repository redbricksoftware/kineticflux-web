import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import type * as ReactRouter from 'react-router';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import { server } from '@/mocks/server';
import { useAuthStore } from '@/auth/authStore';
import { useAlertStore } from '@/stores/alertStore';
// Use the REAL queryClient singleton — it carries the global MutationCache.onError
// sink, which is the single source of the error toast for useUpdateOrg/useDeleteOrg
// (neither hook defines its own onError). A fresh QueryClient would bypass that
// sink and make the "exactly one toast" guard (finding settingstab-1-1) vacuous.
import { queryClient } from '@/api/queryClient';
import { ACME_ORG_ID } from '@/mocks/fixtures/organizations';
import { SettingsTab } from '../SettingsTab';

const mockNavigate = vi.fn();
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return { ...actual, useNavigate: () => mockNavigate };
});

const baseOrg = {
  organizationId: ACME_ORG_ID,
  name: 'Acme Corp',
  slug: 'acme-corp',
  isActive: true,
  memberCount: 3,
  createdAt: '2026-04-01T00:00:00Z',
  updatedAt: '2026-04-01T00:00:00Z',
};

/** GET /organizations/:id handler returning baseOrg merged with overrides. */
function orgGet(overrides: Record<string, unknown> = {}) {
  return http.get(`/organizations/${ACME_ORG_ID}`, () =>
    HttpResponse.json({ ...baseOrg, ...overrides }),
  );
}

async function loginPlatformAdmin() {
  await useAuthStore
    .getState()
    .login({ emailOrUserName: 'platform@redbrick.com', password: 'password' });
}

function renderTab() {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <SettingsTab orgId={ACME_ORG_ID} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function errorAlerts() {
  return useAlertStore.getState().alerts.filter((a) => a.variant === 'error');
}

// authStore.reset() clears STATE but not overridden methods — a test that
// setState()s a custom hasPermission would otherwise leak that override into
// later tests. Capture the pristine method once and restore it every test.
const pristineHasPermission = useAuthStore.getState().hasPermission;

beforeEach(() => {
  useAuthStore.getState().reset();
  useAuthStore.setState({ hasPermission: pristineHasPermission });
  useAlertStore.setState({ alerts: [] });
  queryClient.clear();
  mockNavigate.mockReset();
  localStorage.clear();
});

describe('SettingsTab — failure notifications', () => {
  it('renders existing flowFailureContacts as chips', async () => {
    server.use(orgGet({ flowFailureContacts: ['existing@acme.com'] }));
    await loginPlatformAdmin();
    renderTab();

    await waitFor(() => {
      expect(screen.getByText('existing@acme.com')).toBeInTheDocument();
    });
  });

  it('adds an email and saves the updated list', async () => {
    let patchBody: unknown = null;
    server.use(
      orgGet({ flowFailureContacts: ['existing@acme.com'] }),
      http.patch(`/organizations/${ACME_ORG_ID}`, async ({ request }) => {
        patchBody = await request.json();
        return HttpResponse.json({
          ...baseOrg,
          flowFailureContacts: ['existing@acme.com', 'new@acme.com'],
        });
      }),
    );
    await loginPlatformAdmin();
    renderTab();

    const input = await screen.findByPlaceholderText(/add email/i);
    await userEvent.type(input, 'new@acme.com{Enter}');
    await userEvent.click(screen.getByRole('button', { name: /save notification recipients/i }));

    await waitFor(() => {
      expect(patchBody).toMatchObject({
        flowFailureContacts: ['existing@acme.com', 'new@acme.com'],
      });
    });
  });

  it('removes a contact chip', async () => {
    server.use(orgGet({ flowFailureContacts: ['a@acme.com', 'b@acme.com'] }));
    await loginPlatformAdmin();
    renderTab();

    await screen.findByText('a@acme.com');
    await userEvent.click(screen.getByRole('button', { name: /remove a@acme.com/i }));

    await waitFor(() => expect(screen.queryByText('a@acme.com')).not.toBeInTheDocument());
    expect(screen.getByText('b@acme.com')).toBeInTheDocument();
  });

  // finding settingstab-1-7 — invalid + duplicate no longer silently discard.
  it('rejects an invalid email with a message and keeps the typed value', async () => {
    server.use(orgGet({ flowFailureContacts: [] }));
    await loginPlatformAdmin();
    renderTab();

    const input = await screen.findByPlaceholderText(/add email/i);
    await userEvent.type(input, 'not-an-email{Enter}');

    await waitFor(() =>
      expect(
        useAlertStore.getState().alerts.some((a) => a.title === 'Enter a valid email address.'),
      ).toBe(true),
    );
    // The typed value is preserved so the user can correct it, and no chip is added.
    expect(input).toHaveValue('not-an-email');
    expect(screen.queryByText('not-an-email')).not.toBeInTheDocument();
  });

  it('rejects a duplicate email with a warning message and does not add a second chip', async () => {
    server.use(orgGet({ flowFailureContacts: ['dup@acme.com'] }));
    await loginPlatformAdmin();
    renderTab();

    await screen.findByText('dup@acme.com');
    const input = screen.getByPlaceholderText(/add email/i);
    await userEvent.type(input, 'dup@acme.com{Enter}');

    await waitFor(() =>
      expect(
        useAlertStore
          .getState()
          .alerts.some((a) => a.variant === 'warning' && a.title.includes('dup@acme.com')),
      ).toBe(true),
    );
    expect(screen.getAllByText('dup@acme.com')).toHaveLength(1);
  });

  // finding settingstab-1-6 — a background refetch must not clobber unsaved chips.
  it('preserves an unsaved chip across a background contacts refetch', async () => {
    let getCount = 0;
    server.use(
      http.get(`/organizations/${ACME_ORG_ID}`, () => {
        getCount += 1;
        const flowFailureContacts =
          getCount === 1
            ? ['existing@acme.com']
            : ['existing@acme.com', 'server-added@acme.com'];
        return HttpResponse.json({ ...baseOrg, flowFailureContacts });
      }),
    );
    await loginPlatformAdmin();
    renderTab();

    await screen.findByText('existing@acme.com');
    const input = screen.getByPlaceholderText(/add email/i);
    await userEvent.type(input, 'local-unsaved@acme.com{Enter}');
    expect(screen.getByText('local-unsaved@acme.com')).toBeInTheDocument();

    // Simulate another admin editing the org server-side, then a background refetch.
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ['organizations', ACME_ORG_ID] });
    });
    // Let the re-render triggered by the refetch flush fully — a bare waitFor
    // would resolve on its first poll (local-unsaved still present) BEFORE an
    // unconditional re-seed clobbered it, masking the bug.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });

    // The locally-added, unsaved chip must survive, and the server-side addition
    // must NOT be pulled in while the user has unsaved edits (dirty-guard). An
    // unconditional setContacts(incoming) would drop local-unsaved and show
    // server-added — both assertions below would then fail.
    expect(screen.getByText('local-unsaved@acme.com')).toBeInTheDocument();
    expect(screen.queryByText('server-added@acme.com')).not.toBeInTheDocument();
    expect(screen.getByText('existing@acme.com')).toBeInTheDocument();
  });
});

describe('SettingsTab — general settings save', () => {
  it('PATCHes only the changed fields (patch diff)', async () => {
    let patchBody: unknown = null;
    server.use(
      orgGet({ externalOrgId: 'ext-1' }),
      http.patch(`/organizations/${ACME_ORG_ID}`, async ({ request }) => {
        patchBody = await request.json();
        return HttpResponse.json({ ...baseOrg, name: 'Acme Renamed', externalOrgId: 'ext-1' });
      }),
    );
    await loginPlatformAdmin();
    renderTab();

    const nameInput = await screen.findByLabelText(/^name$/i);
    await waitFor(() => expect(nameInput).toHaveValue('Acme Corp'));
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, 'Acme Renamed');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    // Only `name` changed → the patch must not carry slug/isActive/externalOrgId.
    await waitFor(() => expect(patchBody).toEqual({ name: 'Acme Renamed' }));
    await waitFor(() =>
      expect(useAlertStore.getState().alerts.some((a) => a.variant === 'success')).toBe(true),
    );
  });

  // finding settingstab-1-2 — blanking a required field must surface an inline
  // error, not silently dead-end.
  it('shows an inline validation error when Name is blanked (no silent dead-end)', async () => {
    server.use(orgGet());
    await loginPlatformAdmin();
    renderTab();

    const nameInput = await screen.findByLabelText(/^name$/i);
    await waitFor(() => expect(nameInput).toHaveValue('Acme Corp'));
    await userEvent.clear(nameInput);

    const saveBtn = screen.getByRole('button', { name: 'Save changes' });
    await waitFor(() => expect(saveBtn).toBeEnabled());
    await userEvent.click(saveBtn);

    expect(await screen.findByText('This field is required')).toBeInTheDocument();
  });

  // finding settingstab-1-1 — a failed save shows EXACTLY ONE error toast (global
  // MutationCache sink only; the component no longer double-toasts).
  it('shows exactly one error toast when the general save fails', async () => {
    server.use(
      orgGet(),
      http.patch(`/organizations/${ACME_ORG_ID}`, () =>
        HttpResponse.json({ message: 'Boom' }, { status: 500 }),
      ),
    );
    await loginPlatformAdmin();
    renderTab();

    const nameInput = await screen.findByLabelText(/^name$/i);
    await waitFor(() => expect(nameInput).toHaveValue('Acme Corp'));
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, 'Acme Renamed');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(errorAlerts().length).toBeGreaterThan(0));
    // Settle any late toast before asserting the count is exactly one.
    await new Promise((r) => setTimeout(r, 20));
    expect(errorAlerts()).toHaveLength(1);
  });
});

describe('SettingsTab — decoupled pending state (finding settingstab-1-4)', () => {
  it('a pending contacts save does not relabel the General save button', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      orgGet({ flowFailureContacts: ['a@acme.com'] }),
      http.patch(`/organizations/${ACME_ORG_ID}`, async ({ request }) => {
        const body = (await request.json()) as { flowFailureContacts?: unknown };
        if (body.flowFailureContacts) await gate;
        return HttpResponse.json({ ...baseOrg, flowFailureContacts: ['a@acme.com'] });
      }),
    );
    await loginPlatformAdmin();
    renderTab();

    const contactsSave = await screen.findByRole('button', {
      name: 'Save notification recipients',
    });
    await userEvent.click(contactsSave);

    // Contacts save is now in flight → its own button is disabled…
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Save notification recipients' }),
      ).toBeDisabled(),
    );
    // …but the General button label is UNCHANGED ("Save changes", not "Saving…").
    // With a shared useUpdateOrg this button would read "Saving…" and this query
    // would fail.
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();

    release();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Save notification recipients' }),
      ).toBeEnabled(),
    );
  });

  it('a pending General save does not disable the contacts save button', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      orgGet({ flowFailureContacts: ['a@acme.com'] }),
      http.patch(`/organizations/${ACME_ORG_ID}`, async ({ request }) => {
        const body = (await request.json()) as { name?: string };
        if (body.name) await gate;
        return HttpResponse.json({ ...baseOrg, name: 'Renamed' });
      }),
    );
    await loginPlatformAdmin();
    renderTab();

    const nameInput = await screen.findByLabelText(/^name$/i);
    await waitFor(() => expect(nameInput).toHaveValue('Acme Corp'));
    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, 'Renamed');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    // General save is in flight → its button reads "Saving…"…
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled(),
    );
    // …but the contacts save button is unaffected (enabled). With a shared
    // useUpdateOrg it would be disabled.
    expect(
      screen.getByRole('button', { name: 'Save notification recipients' }),
    ).toBeEnabled();

    release();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument(),
    );
  });
});

describe('SettingsTab — danger zone', () => {
  it('shows the danger zone and deletes + navigates when the user has ORGANIZATION_DELETE', async () => {
    server.use(
      orgGet(),
      http.delete(`/organizations/${ACME_ORG_ID}`, () =>
        HttpResponse.json({ ...baseOrg, isActive: false }),
      ),
    );
    await loginPlatformAdmin();
    renderTab();

    await userEvent.click(await screen.findByRole('button', { name: 'Delete organization' }));
    // Confirm dialog → the confirm button's accessible name is exactly "Delete".
    await userEvent.click(await screen.findByRole('button', { name: /^delete$/i }));

    await waitFor(() =>
      expect(mockNavigate).toHaveBeenCalledWith('/admin/organizations'),
    );
    await waitFor(() =>
      expect(useAlertStore.getState().alerts.some((a) => a.variant === 'success')).toBe(true),
    );
  });

  it('shows no markup in the text about notifications (web-915-04)', async () => {
    server.use(orgGet());
    await loginPlatformAdmin();
    renderTab();
    expect(await screen.findByText(/Email delivery is not yet wired/)).toHaveTextContent(/^Emails notified.*20 addresses\. Email delivery is not yet wired — recipients/);
  });

  it('says before a deletion that it cannot be undone, and what can (web-015-01)', async () => {
    server.use(orgGet());
    await loginPlatformAdmin();
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete organization' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/cannot be undone.*turn off “Active”/);
    expect(dialog).not.toHaveTextContent(/reactivat|reversed/);
  });

  it('hides the danger zone when the user lacks ORGANIZATION_DELETE', async () => {
    server.use(orgGet());
    await loginPlatformAdmin();
    // Deny ORGANIZATION_DELETE only; leave every other permission intact so the
    // page (and AssistCard) still render normally.
    const realHasPermission = useAuthStore.getState().hasPermission;
    useAuthStore.setState({
      hasPermission: (oid, perm) =>
        perm === PermissionENUM.ORGANIZATION_DELETE ? false : realHasPermission(oid, perm),
    });
    renderTab();

    await screen.findByRole('button', { name: 'Save notification recipients' });
    expect(
      screen.queryByRole('button', { name: 'Delete organization' }),
    ).not.toBeInTheDocument();
  });

  // finding settingstab-1-1 — a failed delete shows EXACTLY ONE error toast.
  it('shows exactly one error toast when the delete fails', async () => {
    server.use(
      orgGet(),
      http.delete(`/organizations/${ACME_ORG_ID}`, () =>
        HttpResponse.json({ message: 'Boom' }, { status: 500 }),
      ),
    );
    await loginPlatformAdmin();
    renderTab();

    await userEvent.click(await screen.findByRole('button', { name: 'Delete organization' }));
    await userEvent.click(await screen.findByRole('button', { name: /^delete$/i }));

    await waitFor(() => expect(errorAlerts().length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 20));
    expect(errorAlerts()).toHaveLength(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe('SettingsTab — Assist card', () => {
  it('shows the Assist card for platform admins', async () => {
    server.use(orgGet());
    await loginPlatformAdmin();
    renderTab();

    expect(await screen.findByTestId('assist-card')).toBeInTheDocument();
  });
});

describe('SettingsTab — suspended by platform staff', () => {
  it('says what a suspension stops, and that members keep their access (D11)', async () => {
    server.use(orgGet({ isActive: false }));
    await loginPlatformAdmin();
    renderTab();
    expect(await screen.findByText(/its flows do not run.*members can still sign in/i)).toBeInTheDocument();
  });

  it('tells an administrator of the organization who can reactivate it', async () => {
    server.use(
      orgGet({ isActive: false }),
      http.patch(`/organizations/${ACME_ORG_ID}`, () =>
        HttpResponse.json({ code: 'SUSPENDED_BY_STAFF', message: 'raw' }, { status: 403 }),
      ),
    );
    await loginPlatformAdmin();
    renderTab();

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Organization active' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(errorAlerts()).toHaveLength(1));
    expect(errorAlerts()[0]?.title).toMatch(/platform team suspended this organization/i);
  });
});

describe('SettingsTab — a refetch while the general form is edited (web-033-02)', () => {
  it('keeps what is typed and takes over the fields that are not touched', async () => {
    await loginPlatformAdmin();
    let served: Record<string, unknown> = { flowFailureContacts: ['a@acme.com'] };
    server.use(http.get(`/organizations/${ACME_ORG_ID}`, () => HttpResponse.json({ ...baseOrg, ...served })));
    renderTab();
    const name = await screen.findByLabelText(/^name/i);
    await waitFor(() => expect(name).toHaveValue('Acme Corp'));
    await userEvent.type(name, ' Two');

    served = { flowFailureContacts: ['b@acme.com'], slug: 'acme-new' };
    await act(() => queryClient.invalidateQueries({ queryKey: ['organizations', ACME_ORG_ID] }));

    await waitFor(() => expect(screen.getByLabelText(/^slug/i)).toHaveValue('acme-new'));
    expect(name).toHaveValue('Acme Corp Two');
    expect(screen.getByRole('button', { name: /save changes/i })).toBeEnabled();
  });

  it('is clean after its own save, with what svc made of it', async () => {
    await loginPlatformAdmin();
    let org: Record<string, unknown> = baseOrg;
    server.use(
      http.get(`/organizations/${ACME_ORG_ID}`, () => HttpResponse.json(org)),
      http.patch(`/organizations/${ACME_ORG_ID}`, () => HttpResponse.json((org = { ...baseOrg, name: 'Acme Two' }))),
    );
    renderTab();
    const name = await screen.findByLabelText(/^name/i);
    await waitFor(() => expect(name).toHaveValue('Acme Corp'));
    await userEvent.clear(name);
    await userEvent.type(name, 'Acme Two ');
    await userEvent.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(name).toHaveValue('Acme Two'));
    expect(screen.getByRole('button', { name: /save changes/i })).toBeDisabled();
  });
});
