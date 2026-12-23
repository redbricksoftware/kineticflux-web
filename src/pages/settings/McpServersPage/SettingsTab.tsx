import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { McpServerModeENUM } from '@kineticflux/shared-dto/enums/index';
// Plain-value re-export (no decorators, no NestJS import chain) — same
// rationale as FlowAssignmentRow's MCP_TOOL_NAME_REGEX import: safe to pull
// straight from shared-dto into the browser bundle, and keeps this in
// lockstep with UpdateMcpServerDTO's slug @Matches validator.
import { MCP_SERVER_SLUG_REGEX } from '@kineticflux/shared-dto/mcp-server/mcpServer.constants';
import {
  Section,
  SaveButton,
  SecondaryButton,
  DangerConfirmDialog,
  Input,
  Textarea,
  Field,
  Label,
  Description,
  ErrorMessage,
  RadioGroup,
  Radio,
  Banner,
  UnsavedWork,
} from '@/components/ui';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import { useUpdateMcpServer } from '@/api/mcp-servers/useMcpServerMutations';
import type { McpServerDetailResponseDTO, UpdateMcpServerDTO } from '@/api/mcp-servers';

interface Props {
  orgId: string;
  server: McpServerDetailResponseDTO;
  canManage: boolean;
}

const NAME_MAX = 120;
const SYNC_TIMEOUT_MIN = 1000;
const SYNC_TIMEOUT_MAX = 120000;

/**
 * Detail-page Settings tab (program D task 15, spec §10) — the settings
 * surface that was flagged missing by the whole-branch review: rename,
 * description, sync timeout, mode, and the sensitive slug (canonical-URL)
 * change.
 *
 * Two independent `useUpdateMcpServer` mutation instances are used — one for
 * the general-fields Save, one for the slug change — so their
 * pending/success state never cross-talks (a slug confirm in flight doesn't
 * make the general Save button show "Saving…", and vice versa). Both PATCH
 * the same endpoint and both invalidate the same query key.
 *
 * Field diffing (not a single fixed-shape body): the general Save sends only
 * the fields that actually changed from `server`, so an unedited field is
 * never re-sent — in particular `mode` is omitted unless the radio selection
 * itself changed, keeping the request minimal and avoiding any accidental
 * interaction with the slug-confirmation branch (slug/confirmBreakingSlug-
 * Change are never part of the general-save body).
 *
 * Slug change is gated behind `DangerConfirmDialog` per spec §10 — the slug
 * is this server's canonical URL; changing it breaks every existing client
 * connection (each must re-authorize against the new URL). The "Change Slug"
 * action stays disabled until the field's value actually differs from
 * `server.slug` (trimmed/lowercased), so a no-op edit (or typing then
 * retyping the original value) never opens the confirm dialog or reaches the
 * network — only a real change can trigger the breaking PATCH
 * (`confirmBreakingSlugChange: true`).
 */
export function SettingsTab({ orgId, server, canManage }: Props) {
  const { t } = useTranslation('mcp-servers');
  const pushAlert = useAlertStore((s) => s.push);
  const generalMutation = useUpdateMcpServer(orgId);
  const slugMutation = useUpdateMcpServer(orgId);

  const [name, setName] = useState(server.name);
  const [description, setDescription] = useState(server.description ?? '');
  const [syncTimeoutMs, setSyncTimeoutMs] = useState(String(server.syncTimeoutMs));
  const [mode, setMode] = useState<McpServerModeENUM>(server.mode);

  const [slug, setSlug] = useState(server.slug);
  const [slugConfirmOpen, setSlugConfirmOpen] = useState(false);

  if (!canManage) {
    return (
      <div className="space-y-8">
        <Section title={t('detail.settings.generalTitle')}>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">{t('detail.settings.nameLabel')}</dt>
              <dd className="text-zinc-950 dark:text-white">{server.name}</dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">{t('detail.settings.descriptionLabel')}</dt>
              <dd className="text-zinc-950 dark:text-white">
                {server.description || t('detail.settings.descriptionEmpty')}
              </dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">{t('detail.settings.syncTimeoutLabel')}</dt>
              <dd className="text-zinc-950 dark:text-white">{server.syncTimeoutMs}</dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">{t('form.mode.label')}</dt>
              <dd className="text-zinc-950 dark:text-white">{t(`mode.${server.mode}`)}</dd>
            </div>
            <div>
              <dt className="text-zinc-500 dark:text-zinc-400">{t('card.slugLabel')}</dt>
              <dd className="text-zinc-950 dark:text-white">{server.slug}</dd>
            </div>
          </dl>
        </Section>
      </div>
    );
  }

  const nameTrimmed = name.trim();
  const nameValid = nameTrimmed.length >= 1 && nameTrimmed.length <= NAME_MAX;

  const descriptionTrimmed = description.trim();
  const descriptionNormalized: string | null = descriptionTrimmed === '' ? null : descriptionTrimmed;

  const timeoutNum = Number(syncTimeoutMs);
  const timeoutValid =
    syncTimeoutMs.trim() !== '' &&
    Number.isInteger(timeoutNum) &&
    timeoutNum >= SYNC_TIMEOUT_MIN &&
    timeoutNum <= SYNC_TIMEOUT_MAX;

  const generalDirty =
    nameTrimmed !== server.name ||
    descriptionNormalized !== server.description ||
    timeoutNum !== server.syncTimeoutMs ||
    mode !== server.mode;
  const generalValid = nameValid && timeoutValid;

  const handleSaveGeneral = () => {
    if (!generalValid || !generalDirty) return;
    const body: UpdateMcpServerDTO = {};
    if (nameTrimmed !== server.name) body.name = nameTrimmed;
    if (descriptionNormalized !== server.description) body.description = descriptionNormalized;
    if (timeoutNum !== server.syncTimeoutMs) body.syncTimeoutMs = timeoutNum;
    if (mode !== server.mode) body.mode = mode;

    generalMutation.mutate(
      { mcpServerId: server.mcpServerId, body },
      {
        onError: (err: unknown) => {
          pushAlert({ variant: 'error', title: messageFor(err, t) });
        },
      },
    );
  };

  const slugNormalized = slug.trim().toLowerCase();
  const slugValid = MCP_SERVER_SLUG_REGEX.test(slugNormalized);
  const slugDirty = slugNormalized !== server.slug;

  const handleSlugConfirm = () => {
    slugMutation.mutate(
      { mcpServerId: server.mcpServerId, body: { slug: slugNormalized, confirmBreakingSlugChange: true } },
      {
        onSuccess: () => setSlugConfirmOpen(false),
        onError: (err: unknown) => {
          pushAlert({ variant: 'error', title: messageFor(err, t) });
          setSlugConfirmOpen(false);
        },
      },
    );
  };

  return (
    <div className="space-y-8">
      <UnsavedWork active={generalDirty || slugDirty} />
      <Section title={t('detail.settings.generalTitle')}>
        <div className="space-y-4">
          <Field>
            <Label htmlFor="mcp-settings-name">{t('detail.settings.nameLabel')}</Label>
            <Input
              id="mcp-settings-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={NAME_MAX}
            />
            {!nameValid && <ErrorMessage>{t('detail.settings.nameError')}</ErrorMessage>}
          </Field>

          <Field>
            <Label htmlFor="mcp-settings-description">{t('detail.settings.descriptionLabel')}</Label>
            <Textarea
              id="mcp-settings-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder={t('detail.settings.descriptionPlaceholder')}
            />
          </Field>

          <Field>
            <Label htmlFor="mcp-settings-timeout">{t('detail.settings.syncTimeoutLabel')}</Label>
            <Input
              id="mcp-settings-timeout"
              type="number"
              min={SYNC_TIMEOUT_MIN}
              max={SYNC_TIMEOUT_MAX}
              value={syncTimeoutMs}
              onChange={(e) => setSyncTimeoutMs(e.target.value)}
            />
            <Description>{t('detail.settings.syncTimeoutDescription')}</Description>
            {!timeoutValid && <ErrorMessage>{t('detail.settings.syncTimeoutError')}</ErrorMessage>}
          </Field>

          <Field>
            <Label>{t('form.mode.label')}</Label>
            <RadioGroup
              value={mode}
              onChange={(value) => setMode(value as McpServerModeENUM)}
              name="mcp-settings-mode"
              className="mt-2"
            >
              <Field className="flex items-start gap-3 rounded-md border border-zinc-200 p-3 dark:border-zinc-700">
                <Radio value={McpServerModeENUM.SELECTED} />
                <span className="space-y-0.5">
                  <Label>{t('form.mode.selected.label')}</Label>
                  <Description>{t('form.mode.selected.description')}</Description>
                </span>
              </Field>
              <Field className="flex items-start gap-3 rounded-md border border-zinc-200 p-3 dark:border-zinc-700">
                <Radio value={McpServerModeENUM.ALL_EXCEPT} />
                <span className="space-y-0.5">
                  <Label>{t('form.mode.allExcept.label')}</Label>
                  <Description>{t('form.mode.allExcept.description')}</Description>
                </span>
              </Field>
            </RadioGroup>
            {mode === McpServerModeENUM.ALL_EXCEPT && (
              <Banner intent="warning" className="mt-3">
                {t('form.mode.allExceptWarning')}
              </Banner>
            )}
          </Field>

          <div className="flex items-center gap-2">
            <SaveButton onClick={handleSaveGeneral} disabled={!generalDirty || !generalValid || generalMutation.isPending}>
              {generalMutation.isPending ? t('common:actions.saving') : t('common:actions.save')}
            </SaveButton>
            {generalMutation.isSuccess && (
              <span className="text-xs text-green-600 dark:text-green-400">
                {t('detail.settings.saved')}
              </span>
            )}
          </div>
        </div>
      </Section>

      <Section title={t('detail.settings.dangerTitle')}>
        <Banner intent="danger" className="mb-3">
          {t('detail.settings.slugWarning')}
        </Banner>
        <Field>
          <Label htmlFor="mcp-settings-slug">{t('card.slugLabel')}</Label>
          <Input id="mcp-settings-slug" value={slug} onChange={(e) => setSlug(e.target.value)} />
          {!slugValid && <ErrorMessage>{t('detail.settings.slugError')}</ErrorMessage>}
        </Field>
        <div className="mt-3">
          <SecondaryButton
            className="border-amber-700 text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950"
            onClick={() => setSlugConfirmOpen(true)}
            disabled={!slugDirty || !slugValid || slugMutation.isPending}
          >
            {t('detail.settings.changeSlug')}
          </SecondaryButton>
        </div>
      </Section>

      <DangerConfirmDialog
        open={slugConfirmOpen}
        onClose={() => setSlugConfirmOpen(false)}
        onConfirm={handleSlugConfirm}
        title={t('detail.settings.confirm.slug.title')}
        description={t('detail.settings.confirm.slug.body', { oldSlug: server.slug, newSlug: slugNormalized })}
        confirmLabel={t('detail.settings.changeSlug')}
        cancelLabel={t('common:actions.cancel')}
        busy={slugMutation.isPending}
      />
    </div>
  );
}
