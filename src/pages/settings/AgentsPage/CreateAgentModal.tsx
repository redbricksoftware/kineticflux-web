import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useAlertStore } from '@/stores/alertStore';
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
          const e = err as { response?: { status?: number }; message?: string };
          if (e.response?.status === 409) {
            pushAlert({ variant: 'error', title: t('agents.error.onePerOrg') });
          } else {
            pushAlert({ variant: 'error', title: e.message ?? 'Failed to create agent' });
          }
        },
      },
    );
  };

  const nameValid = name.trim().length >= 1 && name.trim().length <= 120;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('agents.create')}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label htmlFor="agent-name">{t('agents.form.name')} *</Label>
            <Input
              id="agent-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('agents.form.namePlaceholder')}
              maxLength={120}
              autoFocus
            />
          </div>

          <div>
            <Label htmlFor="agent-desc">{t('agents.form.description')}</Label>
            <Input
              id="agent-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('agents.form.descriptionPlaceholder')}
              maxLength={500}
            />
          </div>

          <div>
            <Label htmlFor="agent-ip">
              {t('agents.form.ipAllowlist')}{' '}
              <span className="text-muted-fg font-normal">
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
              <p className="mt-1 text-xs text-red-400">{cidrError}</p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose} disabled={createMutation.isPending}>
            {t('agents.form.cancel')}
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={!nameValid || createMutation.isPending}
          >
            {createMutation.isPending ? '...' : t('agents.form.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
