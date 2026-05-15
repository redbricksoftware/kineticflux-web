import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useUpdateFlow } from '@/api/flows/useUpdateFlow';
import { useAlertStore } from '@/stores/alertStore';

export interface SettingsTabProps {
  organizationId: string;
  flowId: string;
  flowFailureContact: string | null;
}

export function SettingsTab({ organizationId, flowId, flowFailureContact }: SettingsTabProps) {
  const { t } = useTranslation('canvas');
  const [value, setValue] = useState(flowFailureContact ?? '');
  const updateFlow = useUpdateFlow(organizationId, flowId);
  const pushAlert = useAlertStore((s) => s.push);

  async function onSave() {
    const trimmed = value.trim();
    const next: string | null = trimmed === '' ? null : trimmed;
    if (next !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
      pushAlert({ variant: 'error', title: t('settings.tab.settings.invalidEmail') });
      return;
    }
    try {
      await updateFlow.mutateAsync({ flowFailureContact: next });
      pushAlert({ variant: 'success', title: t('settings.tab.settings.saved') });
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('settings.tab.settings.saved');
      pushAlert({ variant: 'error', title: msg });
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-fg">
        {t('settings.tab.settings.header')}{' '}
        <strong>{t('settings.tab.settings.emailWarning')}</strong>
      </p>

      <div className="space-y-2">
        <Label htmlFor="flow-failure-contact">{t('settings.tab.settings.failureContact.label')}</Label>
        <Input
          id="flow-failure-contact"
          type="email"
          placeholder={t('settings.tab.settings.failureContact.placeholder')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <p className="text-xs text-muted-fg">
          {t('settings.tab.settings.failureContact.hint')}
        </p>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" type="button" onClick={() => setValue('')}>
          {t('settings.tab.settings.clear')}
        </Button>
        <Button type="button" onClick={() => void onSave()} disabled={updateFlow.isPending}>
          {t('settings.tab.settings.save')}
        </Button>
      </div>
    </div>
  );
}
