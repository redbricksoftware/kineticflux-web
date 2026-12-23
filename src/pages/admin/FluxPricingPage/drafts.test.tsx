import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/auth/authStore';
import { server } from '@/mocks/server';
import { renderWithProviders } from '@/test/renderWithProviders';
import { TierRateForm } from './TierRateForm';

const llm = { id: 'l-1', slug: 'anthropic', displayName: 'Anthropic' };
const model = {
  id: 'm-1', slug: 'opus', displayName: 'Opus',
  currentPrice: { inputMicroCentsPerToken: '1500', outputMicroCentsPerToken: '7500', cacheWriteMicroCentsPerToken: '1875', cacheReadMicroCentsPerToken: '150' },
};
vi.mock('@kineticflux/token-svc-ui', () => ({
  useCatalogLlms: () => ({ data: { items: [llm] } }),
  useCatalogModels: () => ({ data: { items: [model] } }),
}));

const RATES = '/admin/token-svc/credit/tier-rates';
const row = {
  id: 'd-1', tierKey: 'DEEP', version: '1.0', status: 'DRAFT', provider: 'anthropic', modelSlug: 'opus',
  inPerCredit: 440, outPerCredit: 88, cacheReadPerCredit: 4400, cacheWritePerCredit: 352, marginTargetBps: 15000, marginFloorBps: 12000,
  rateChangeNote: 'why', notifyTenants: true, createdAt: '2026-12-23T10:00:00.000Z',
};
const refuse = (status: number, code?: string) => HttpResponse.json({ code, message: 'raw' }, { status });

let drafts: (typeof row)[];
let sent: { method: string; path: string; body?: unknown }[];

beforeEach(() => {
  drafts = [row, { ...row, id: 'd-2', version: '2.0', modelSlug: 'retired' }];
  sent = [];
  useAuthStore.setState({ user: { userId: 'u-1', emailOrUserName: 'a', name: 'A', preferredTheme: 'light', mustChangePassword: false } });
  server.use(
    http.get(`${RATES}/drafts`, () => HttpResponse.json({ items: drafts, nextCursor: null })),
    http.post(RATES, async ({ request }) => {
      sent.push({ method: 'POST', path: '', body: await request.json() });
      return refuse(409, 'TIER_VERSION_EXISTS');
    }),
    http.patch(`${RATES}/:id`, async ({ request, params }) => {
      const body = (await request.json()) as object;
      sent.push({ method: 'PATCH', path: String(params.id), body });
      drafts = drafts.map((d) => (d.id === params.id ? { ...d, ...body } : d));
      return HttpResponse.json(drafts.find((d) => d.id === params.id));
    }),
    http.delete(`${RATES}/:id`, ({ params }) => {
      sent.push({ method: 'DELETE', path: String(params.id) });
      drafts = drafts.filter((d) => d.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
});

const show = () => renderWithProviders(<TierRateForm creditValueMicroCents={990_000} />);
const click = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));
const input = () => screen.getByLabelText(/input tokens/i);
const publish = () => screen.getByRole('button', { name: 'Publish' });

describe('drafts of tier rates (web-032-02)', () => {
  it('a draft is opened, corrected and saved under its version, and only then published', async () => {
    show();
    await click('Edit draft Deep 1.0');
    expect(input()).toHaveValue(440);
    expect(screen.getByLabelText('Version')).toBeDisabled();
    expect(screen.getByLabelText('Tier')).toBeDisabled();
    expect(screen.getByLabelText(/rate change note/i)).toHaveValue('why');
    expect(publish()).toBeEnabled();

    fireEvent.change(input(), { target: { value: '450' } });
    fireEvent.change(screen.getByLabelText(/rate change note/i), { target: { value: '' } });
    expect(publish()).toBeDisabled();
    await click('Save draft');
    await waitFor(() => expect(publish()).toBeEnabled());
    expect(sent).toEqual([{ method: 'PATCH', path: 'd-1', body: {
      provider: 'anthropic', modelSlug: 'opus', inPerCredit: 450, outPerCredit: 88, cacheReadPerCredit: 4400, cacheWritePerCredit: 352,
      marginTargetBps: 15000, marginFloorBps: 12000, rateChangeNote: null, notifyTenants: true,
    } }]);
  });

  it('a version that exists is said, and what to do', async () => {
    show();
    await screen.findByRole('button', { name: 'Edit draft Deep 1.0' });
    await click('Save draft');
    expect(await screen.findByText(/This version of the tier exists already\. Edit its draft/)).toBeInTheDocument();
  });

  it('is deleted after a question, and what is in the form can be saved as a new one', async () => {
    show();
    await click('Edit draft Deep 1.0');
    await click('Delete draft Deep 1.0');
    expect(sent).toEqual([]);
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Edit draft Deep 1.0' })).not.toBeInTheDocument());
    expect(sent).toEqual([{ method: 'DELETE', path: 'd-1' }]);
    expect(input()).toHaveValue(440);
    expect(screen.getByLabelText('Version')).toBeEnabled();
    expect(publish()).toBeDisabled();
  });

  it('asks before it replaces what is not saved', async () => {
    show();
    await screen.findByRole('button', { name: 'Edit draft Deep 1.0' });
    fireEvent.change(input(), { target: { value: '7' } });
    await click('Edit draft Deep 1.0');
    const dialog = await screen.findByRole('dialog');
    expect(input()).toHaveValue(7);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Open the draft' }));
    await waitFor(() => expect(input()).toHaveValue(440));
  });

  it('is not published when it was changed meanwhile, until it is saved or opened again', async () => {
    server.use(http.post(`${RATES}/d-1/publish`, () => {
      drafts = [{ ...row, inPerCredit: 999 }];
      return refuse(409, 'TIER_DRAFT_CHANGED');
    }));
    show();
    await click('Edit draft Deep 1.0');
    await userEvent.click(publish());
    expect(await screen.findByText(/changed meanwhile, and nothing was published/)).toBeInTheDocument();
    expect(publish()).toBeDisabled();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Edit draft Deep 2.0' })).not.toBeInTheDocument());
    await click('Edit draft Deep 1.0');
    expect(input()).toHaveValue(999);
    expect(publish()).toBeEnabled();
  });

  it.each([[404, undefined, /no longer exists\. Save to make it again/], [409, 'TIER_NOT_A_DRAFT', /published already and cannot be changed/]])(
    'keeps what was typed when the draft is gone or published (%s)', async (status, code, text) => {
      server.use(http.patch(`${RATES}/d-1`, () => refuse(status, code)));
      show();
      await click('Edit draft Deep 1.0');
      fireEvent.change(input(), { target: { value: '451' } });
      await click('Save draft');
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(input()).toHaveValue(451);
      expect(screen.getByLabelText('Version')).toBeEnabled();
    });

  it('shows the model of a draft also when the catalog has it no longer', async () => {
    show();
    await click('Edit draft Deep 2.0');
    expect(screen.getByLabelText('Model')).toHaveValue('retired');
    expect(screen.getByText(/No price on file/)).toBeInTheDocument();
    expect(publish()).toBeDisabled();
  });
});
