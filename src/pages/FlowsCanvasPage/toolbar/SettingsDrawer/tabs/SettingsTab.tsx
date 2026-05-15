import { useEffect, useState } from 'react';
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
  const [value, setValue] = useState(flowFailureContact ?? '');
  const updateFlow = useUpdateFlow(organizationId, flowId);
  const pushAlert = useAlertStore((s) => s.push);

  useEffect(() => {
    setValue(flowFailureContact ?? '');
  }, [flowFailureContact]);

  async function onSave() {
    const trimmed = value.trim();
    const next: string | null = trimmed === '' ? null : trimmed;
    if (next !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
      pushAlert({ variant: 'error', title: 'Enter a valid email or clear the field' });
      return;
    }
    try {
      await updateFlow.mutateAsync({ flowFailureContact: next });
      pushAlert({ variant: 'success', title: 'Flow settings saved' });
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Could not save flow settings';
      pushAlert({ variant: 'error', title: msg });
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-fg">
        Configure flow-level options.{' '}
        <strong>Email delivery is not yet wired</strong> — recipients are stored, but no email is
        sent today.
      </p>

      <div className="space-y-2">
        <Label htmlFor="flow-failure-contact">Additional failure-notification recipient</Label>
        <Input
          id="flow-failure-contact"
          type="email"
          placeholder="email@example.com"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <p className="text-xs text-muted-fg">
          Emailed in addition to the org-wide list when this flow fails. Leave empty to use only
          the org list.
        </p>
      </div>

      <div className="flex justify-end gap-2 pt-2">
        <Button variant="ghost" type="button" onClick={() => setValue('')}>
          Clear
        </Button>
        <Button type="button" onClick={() => void onSave()} disabled={updateFlow.isPending}>
          Save
        </Button>
      </div>
    </div>
  );
}
