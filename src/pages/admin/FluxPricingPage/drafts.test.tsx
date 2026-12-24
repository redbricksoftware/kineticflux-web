import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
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
vi.mock('@redbricksoftware/token-svc-ui', () => ({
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

let drafts: (typeof row & { revision?: number })[];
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
    expect(input()).toHaveValue('440');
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
    expect(input()).toHaveValue('440');
    expect(screen.getByLabelText('Version')).toBeEnabled();
    expect(publish()).toBeDisabled();
    // It is saved nowhere now, so it is not replaced without a question.
    await click('Edit draft Deep 2.0');
    expect(await screen.findByRole('dialog')).toHaveTextContent('Replace what is in the form?');
  });

  it('asks before it replaces what is not saved', async () => {
    show();
    await screen.findByRole('button', { name: 'Edit draft Deep 1.0' });
    fireEvent.change(input(), { target: { value: '7' } });
    await click('Edit draft Deep 1.0');
    const dialog = await screen.findByRole('dialog');
    expect(input()).toHaveValue('7');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Open the draft' }));
    await waitFor(() => expect(input()).toHaveValue('440'));
  });

  describe('somebody else at the same draft', () => {
    const publishBodies: unknown[] = [];
    const answerPublish = (answer: () => Response) =>
      server.use(http.post(`${RATES}/d-1/publish`, async ({ request }) => {
        publishBodies.push(await request.json());
        return answer();
      }));
    const changed = (current?: object | null) => HttpResponse.json({ code: 'TIER_DRAFT_CHANGED', message: 'raw', current }, { status: 409 });
    beforeEach(() => {
      publishBodies.length = 0;
      drafts = drafts.map((d) => ({ ...d, revision: 3 }));
    });

    it('is published only as it was looked at: the new values are shown, and it is asked again', async () => {
      const now = { ...row, inPerCredit: 999, revision: 4 };
      answerPublish(() => (publishBodies.length === 1 ? changed(now) : HttpResponse.json({ marginReadout: { costPerCreditMicroCents: { input: 1, output: 1, cacheRead: 1, cacheWrite: 1 }, blendedMarginBps: 1 } })));
      show();
      await click('Edit draft Deep 1.0');
      await userEvent.click(publish());
      expect(await screen.findByText(/changed meanwhile, and nothing was published\. Its new values are shown/)).toBeInTheDocument();
      expect(input()).toHaveValue('999');
      expect(publishBodies).toEqual([{ publishedBy: 'u-1', expectedRevision: 3 }]);
      await userEvent.click(publish());
      await waitFor(() => expect(publishBodies[1]).toEqual({ publishedBy: 'u-1', expectedRevision: 4 }));
    });

    it('is published with the revision that the save has made', async () => {
      let answer = () => {};
      server.use(http.patch(`${RATES}/d-1`, async ({ request }) => {
        await new Promise<void>((resolve) => { answer = resolve; });
        return HttpResponse.json({ ...row, ...((await request.json()) as object), revision: 8 });
      }));
      answerPublish(() => refuse(500));
      show();
      await click('Edit draft Deep 1.0');
      await click('Save draft');
      await waitFor(() => expect(publish()).toBeDisabled()); // although the form shows what is saved
      await waitFor(() => { answer(); expect(publish()).toBeEnabled(); });
      await userEvent.click(publish());
      await waitFor(() => expect(publishBodies).toEqual([{ publishedBy: 'u-1', expectedRevision: 8 }]));
    });

    it.each([
      ['deleted it', null, /no longer exists/],
      ['published it', { ...row, status: 'PUBLISHED', inPerCredit: 999, revision: 4 }, /published already and cannot be changed/],
    ])('says it when somebody else has %s', async (_what, current, text) => {
      answerPublish(() => changed(current));
      show();
      await click('Edit draft Deep 1.0');
      await userEvent.click(publish());
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(publish()).toBeDisabled();
      expect(screen.getByLabelText('Version')).toBeEnabled();
    });

    it('says it when it is published already, and offers no second try', async () => {
      answerPublish(() => refuse(409, 'TIER_NOT_A_DRAFT'));
      show();
      await click('Edit draft Deep 1.0');
      await userEvent.click(publish());
      expect(await screen.findByText(/published already and cannot be changed/)).toBeInTheDocument();
      expect(publish()).toBeDisabled();
    });

    describe('is not saved over it (928-02)', () => {
      const saves: { inPerCredit: number; expectedRevision?: number }[] = [];
      const answerSave = (current: object | null) => {
        saves.length = 0;
        server.use(http.patch(`${RATES}/d-1`, async ({ request }) => {
          const body = (await request.json()) as (typeof saves)[number];
          saves.push(body);
          return saves.length === 1 ? changed(current) : HttpResponse.json({ ...row, ...body, revision: 5 });
        }));
      };
      const typeAndSave = async () => {
        show();
        await click('Edit draft Deep 1.0');
        fireEvent.change(input(), { target: { value: '451' } });
        await click('Save draft');
      };

      it('but only when that is asked for once more, and what was typed stays', async () => {
        answerSave({ ...row, inPerCredit: 999, revision: 4 });
        await typeAndSave();
        expect(await screen.findByText(/Somebody else has changed this draft meanwhile, so nothing was saved/)).toBeInTheDocument();
        expect(input()).toHaveValue('451');
        expect(publish()).toBeDisabled();
        await click('Save draft');
        await waitFor(() => expect(publish()).toBeEnabled());
        expect(saves).toEqual([3, 4].map((expectedRevision) => expect.objectContaining({ inPerCredit: 451, expectedRevision }) as unknown));
      });

      it('and their values are opened from the list only after a question', async () => {
        answerSave({ ...row, inPerCredit: 999, revision: 4 });
        await typeAndSave();
        await screen.findByText(/nothing was saved/);
        await click('Edit draft Deep 1.0');
        expect(await screen.findByRole('dialog')).toHaveTextContent('Replace what is in the form?');
      });

      it.each([
        ['deleted', null, /no longer exists/],
        ['published', { ...row, status: 'PUBLISHED', revision: 4 }, /published already and cannot be changed/],
      ])('and one that is %s can be saved as a new one', async (_what, current, text) => {
        answerSave(current);
        await typeAndSave();
        expect(await screen.findByText(text)).toBeInTheDocument();
        expect(input()).toHaveValue('451');
        expect(screen.getByLabelText('Version')).toBeEnabled();
      });
    });

    it('locks the form until a publish is answered', async () => {
      let answer = () => {};
      server.use(http.post(`${RATES}/d-1/publish`, async () => {
        await new Promise<void>((resolve) => { answer = resolve; });
        return refuse(500);
      }));
      show();
      await click('Edit draft Deep 1.0');
      await userEvent.click(publish());
      await waitFor(() => expect(input()).toBeDisabled());
      for (const name of ['Edit draft Deep 2.0', 'Delete draft Deep 1.0', 'Make another version', 'Save draft', /^Publish/]) expect(screen.getByRole('button', { name })).toBeDisabled();
      answer();
      await waitFor(() => expect(publish()).toBeEnabled());
      expect(input()).toBeEnabled();
    });

    it('with an older token-svc it is published after it was saved or opened again', async () => {
      drafts = [row];
      answerPublish(() => {
        drafts = [{ ...row, inPerCredit: 999 }];
        return changed();
      });
      show();
      await click('Edit draft Deep 1.0');
      await userEvent.click(publish());
      expect(await screen.findByText(/changed meanwhile, and nothing was published/)).toBeInTheDocument();
      expect(publishBodies).toEqual([{ publishedBy: 'u-1' }]);
      expect(publish()).toBeDisabled();
      await waitFor(() => expect(screen.getByRole('button', { name: 'Edit draft Deep 1.0' })).toBeEnabled());
      await click('Edit draft Deep 1.0');
      await waitFor(() => expect(input()).toHaveValue('999'));
      expect(publish()).toBeEnabled();
    });
  });

  it('nothing else is opened, typed, saved or published while a save runs, and two clicks save once', async () => {
    let answer = () => {};
    server.use(http.patch(`${RATES}/:id`, async ({ request, params }) => {
      sent.push({ method: 'PATCH', path: String(params.id) });
      const body = (await request.json()) as object;
      await new Promise<void>((resolve) => { answer = resolve; });
      return HttpResponse.json({ ...row, ...body });
    }));
    show();
    await click('Edit draft Deep 1.0');
    fireEvent.change(input(), { target: { value: '450' } });
    const save = screen.getByRole('button', { name: 'Save draft' });
    act(() => { save.click(); save.click(); });
    await waitFor(() => expect(sent).toHaveLength(1));
    for (const name of ['Edit draft Deep 2.0', 'Delete draft Deep 1.0', 'Make another version', 'Publish']) expect(screen.getByRole('button', { name })).toBeDisabled();
    expect(input()).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /notify tenants/i })).toHaveAttribute('aria-disabled', 'true');
    answer();
    await waitFor(() => expect(publish()).toBeEnabled());
    expect(sent).toHaveLength(1);
    expect(input()).toHaveValue('450');
  });

  it('asks before another draft replaces what is left of one that is gone', async () => {
    server.use(http.patch(`${RATES}/d-1`, () => refuse(404)));
    show();
    await click('Edit draft Deep 1.0');
    await click('Save draft');
    await screen.findByText(/no longer exists/);
    await click('Edit draft Deep 2.0');
    expect(await screen.findByRole('dialog')).toHaveTextContent('Replace what is in the form?');
    expect(screen.getByLabelText('Version')).toHaveValue('1.0');
  });

  it.each([[404, undefined, /no longer exists\. Save to make it again/], [409, 'TIER_NOT_A_DRAFT', /published already and cannot be changed/]])(
    'keeps what was typed when the draft is gone or published (%s)', async (status, code, text) => {
      server.use(http.patch(`${RATES}/d-1`, () => refuse(status, code)));
      show();
      await click('Edit draft Deep 1.0');
      fireEvent.change(input(), { target: { value: '451' } });
      await click('Save draft');
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(input()).toHaveValue('451');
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
