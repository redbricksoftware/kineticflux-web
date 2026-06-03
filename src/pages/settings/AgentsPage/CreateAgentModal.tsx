import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FormDialog,
  PrimaryButton,
  CancelButton,
  Input,
  Textarea,
  Field,
  Label,
  ErrorMessage,
} from '@/components/ui';
import { useAlertStore } from '@/stores/alertStore';
import { messageFor } from '@/lib/httpError';
import { useCreateAgent } from '@/api/agents/useAgentMutations';
import { parseCidrLines } from './agentUtils';
import type { AgentRegistrationResponseDto } from '@/api/agents';

interface Props {
  open: boolean;
  onClose: () => void;
  orgId: string;
  onCreated: (data: AgentRegistrationResponseDto) => void;
}

export function CreateAgentModal({ open, onClose, orgId, onCreated }: Props) {
  const { t } = useTranslation('settings');
  const pushAlert = useAlertStore((s) => s.push);
  const createMutation = useCreateAgent(orgId);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [ipText, setIpText] = useState('');
  const [cidrError, setCidrError] = useState('');

  const resetForm = () => {
    setName('');
    setDescription('');
    setIpText('');
    setCidrError('');
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = () => {
    const parsed = parseCidrLines(ipText);
    const first = parsed.errors[0];
    if (first) {
      setCidrError(t('agents.form.ipAllowlistError', { line: first.line, value: first.value }));
      return;
    }
    setCidrError('');

    createMutation.mutate(
      {
        name: name.trim(),
        description: description.trim() || undefined,
        egressIpAllowlist: parsed.valid.length > 0 ? parsed.valid : undefined,
      },
      {
        onSuccess: (data) => {
          resetForm();
          onClose();
          onCreated(data);
        },
        onError: (err: unknown) => {
          const status = (err as { response?: { status?: number } }).response?.status;
          if (status === 409) {
            pushAlert({ variant: 'error', title: t('agents.error.onePerOrg') });
          } else {
            pushAlert({ variant: 'error', title: messageFor(err, t) });
          }
        },
      },
    );
  };

  const nameValid = name.trim().length >= 1 && name.trim().length <= 120;

  return (
    <FormDialog
      open={open}
      onClose={handleClose}
      title={t('agents.create')}
      footer={
        <>
          <CancelButton onClick={handleClose} disabled={createMutation.isPending}>
            {t('agents.form.cancel')}
          </CancelButton>
          <PrimaryButton
            onClick={handleSubmit}
            disabled={!nameValid || createMutation.isPending}
          >
            {createMutation.isPending ? '...' : t('agents.form.submit')}
          </PrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <Field>
          <Label htmlFor="agent-name">{t('agents.form.name')} *</Label>
          <Input
            id="agent-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('agents.form.namePlaceholder')}
            maxLength={120}
            autoFocus
          />
        </Field>

        <Field>
          <Label htmlFor="agent-desc">{t('agents.form.description')}</Label>
          <Input
            id="agent-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('agents.form.descriptionPlaceholder')}
            maxLength={500}
          />
        </Field>

        <Field>
          <Label htmlFor="agent-ip">
            {t('agents.form.ipAllowlist')}{' '}
            <span className="text-zinc-500 font-normal">
              ({t('agents.form.ipAllowlistHelp')})
            </span>
          </Label>
          <Textarea
            id="agent-ip"
            value={ipText}
            onChange={(e) => {
              setIpText(e.target.value);
              setCidrError('');
            }}
            placeholder="10.0.0.0/8&#10;172.16.0.0/12"
            rows={3}
            className="font-mono text-xs"
          />
          {cidrError && (
            <ErrorMessage>{cidrError}</ErrorMessage>
          )}
        </Field>
      </div>
    </FormDialog>
  );
}
