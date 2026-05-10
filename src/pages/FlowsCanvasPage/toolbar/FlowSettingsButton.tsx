import { useEffect, useState } from 'react';
import { Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useUpdateFlow } from '@/api/flows/useUpdateFlow';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthStore } from '@/auth/authStore';

export interface FlowSettingsButtonProps {
  flowId: string;
  flowFailureContact: string | null;
}

export function FlowSettingsButton({ flowId, flowFailureContact }: FlowSettingsButtonProps) {
  const organizationId = useAuthStore(
    (s) => s.userPermissions.find((e) => e.organizationId !== null)?.organizationId ?? '',
  );

  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(flowFailureContact ?? '');
  const updateFlow = useUpdateFlow(organizationId, flowId);
  const pushAlert = useAlertStore((s) => s.push);

  useEffect(() => {
    if (open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setValue(flowFailureContact ?? '');
    }
  }, [open, flowFailureContact]);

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
      setOpen(false);
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        'Could not save flow settings';
      pushAlert({ variant: 'error', title: msg });
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label="Flow settings">
          <Settings className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Flow settings</DialogTitle>
          <DialogDescription>
            Configure flow-level options.{' '}
            <strong>Email delivery is not yet wired</strong> — recipients are stored, but no email
            is sent today.
          </DialogDescription>
        </DialogHeader>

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

        <DialogFooter className="gap-2">
          <Button
            variant="ghost"
            type="button"
            onClick={() => setValue('')}
          >
            Clear
          </Button>
          <Button type="button" onClick={() => void onSave()} disabled={updateFlow.isPending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
