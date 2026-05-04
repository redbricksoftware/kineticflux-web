import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { AxiosError } from 'axios';
import { useCreateFlow } from '@/api/flows/useCreateFlow';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { Flow } from '@kineticflux/shared-dto/dist/runs/flow.entity';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Props {
  orgId: string;
  onClose: () => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function extractErrorMessage(err: unknown): string {
  const axiosErr = err as AxiosError<{ message?: string }>;
  return (
    axiosErr?.response?.data?.message ??
    (err instanceof Error ? err.message : 'Something went wrong')
  );
}

// ── Component ─────────────────────────────────────────────────────────────────

export function NewFlowDialog({ orgId, onClose }: Props) {
  const navigate = useNavigate();
  const mutation = useCreateFlow(orgId);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const nameRef = useRef<HTMLInputElement>(null);

  const isDisabled = name.trim() === '' || mutation.isPending;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    const dto = {
      name: name.trim(),
      ...(description.trim() ? { description: description.trim() } : {}),
    };

    try {
      const created = await mutation.mutateAsync(dto);
      await navigate(`/flows/${(created as Flow).flowId}`);
    } catch (err: unknown) {
      setErrorMessage(extractErrorMessage(err));
    }
  }

  return (
    <Dialog open onOpenChange={(isOpen) => { if (!isOpen) onClose(); }}>
      <DialogContent
        className="max-w-md [&>button]:hidden"
        aria-describedby={undefined}
        role="dialog"
        aria-label="Create new flow"
      >
        <DialogHeader>
          <DialogTitle>Create new flow</DialogTitle>
          <DialogDescription className="sr-only">
            Enter a name and optional description for your new flow.
          </DialogDescription>
        </DialogHeader>

        <form id="new-flow-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="new-flow-name">
              Name <span aria-hidden="true">*</span>
            </Label>
            <Input
              id="new-flow-name"
              ref={nameRef}
              autoFocus
              required
              maxLength={255}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My flow"
            />
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <Label htmlFor="new-flow-description">Description</Label>
            <Textarea
              id="new-flow-description"
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
              rows={3}
            />
          </div>

          {/* Inline error */}
          {errorMessage !== null && (
            <div
              role="alert"
              className="rounded-md bg-red-50 p-2 text-xs text-red-900"
            >
              {errorMessage}
            </div>
          )}
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="new-flow-form"
            disabled={isDisabled}
          >
            {mutation.isPending ? 'Creating…' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
