import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { McpServerModeENUM } from '@kineticflux/shared-dto/enums/index';
import {
  FormDialog,
  PrimaryButton,
  CancelButton,
  Input,
  Field,
  Label,
  Description,
  RadioGroup,
  Radio,
  Banner,
} from '@/components/ui';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import { useCreateMcpServer } from '@/api/mcp-servers/useMcpServerMutations';
import type { McpServerResponseDTO } from '@/api/mcp-servers';
import { slugPreview } from './mcpServerUtils';

interface Props {
  open: boolean;
  onClose: () => void;
  orgId: string;
  onCreated: (server: McpServerResponseDTO) => void;
}

export function CreateMcpServerModal({ open, onClose, orgId, onCreated }: Props) {
  const { t } = useTranslation('mcp-servers');
  const pushAlert = useAlertStore((s) => s.push);
  const createMutation = useCreateMcpServer(orgId);

  const [name, setName] = useState('');
  // Fail-closed default (spec §15): a newly-created server exposes nothing
  // until flows are explicitly attached. ALL_EXCEPT (every published+callable
  // flow exposed automatically, minus exclusions) is an opt-in the user must
  // deliberately choose — see the warning banner below.
  const [mode, setMode] = useState<McpServerModeENUM>(McpServerModeENUM.SELECTED);

  const resetForm = () => {
    setName('');
    setMode(McpServerModeENUM.SELECTED);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = () => {
    createMutation.mutate(
      { name: name.trim(), mode },
      {
        onSuccess: (server) => {
          resetForm();
          onClose();
          onCreated(server);
        },
        onError: (err: unknown) => {
          pushAlert({ variant: 'error', title: messageFor(err, t) });
        },
      },
    );
  };

  const nameValid = name.trim().length >= 1 && name.trim().length <= 120;
  const preview = slugPreview(name);

  return (
    <FormDialog
      open={open}
      onClose={handleClose}
      title={t('create')}
      footer={
        <>
          <CancelButton onClick={handleClose} disabled={createMutation.isPending}>
            {t('form.cancel')}
          </CancelButton>
          <PrimaryButton onClick={handleSubmit} disabled={!nameValid || createMutation.isPending}>
            {createMutation.isPending ? t('form.submitting') : t('form.submit')}
          </PrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <Field>
          <Label htmlFor="mcp-server-name">{t('form.name')} *</Label>
          <Input
            id="mcp-server-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('form.namePlaceholder')}
            maxLength={120}
            autoFocus
          />
          {preview && (
            <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              {t('form.slugPreview', { slug: preview })}
            </p>
          )}
        </Field>

        <Field>
          <Label>{t('form.mode.label')}</Label>
          <RadioGroup
            value={mode}
            onChange={(value) => setMode(value as McpServerModeENUM)}
            name="mcp-server-mode"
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
      </div>
    </FormDialog>
  );
}
