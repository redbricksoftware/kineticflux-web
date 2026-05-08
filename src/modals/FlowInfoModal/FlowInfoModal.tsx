import { useEffect, useState } from 'react';
import type { AxiosError } from 'axios';
import { useUpdateFlowInfo } from '@/api/flows/useUpdateFlowInfo';
import IconPickerField from '@/components/common/IconPickerField';
import GradientPickerField from '@/components/common/GradientPickerField';

const NAME_MAX = 120;
const DESCRIPTION_MAX = 2000;

interface Props {
  open: boolean;
  organizationId: string;
  flowId: string;
  initialName: string;
  initialDescription: string | null;
  initialIcon?: string | null;
  initialGradient?: string | null;
  onClose: () => void;
  onSaved?: (saved: { name: string; description: string | null; icon: string; gradient: string }) => void;
}

export function FlowInfoModal({
  open,
  organizationId,
  flowId,
  initialName,
  initialDescription,
  initialIcon,
  initialGradient,
  onClose,
  onSaved,
}: Props) {
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription ?? '');
  const [icon, setIcon] = useState(initialIcon ?? 'Workflow');
  const [gradient, setGradient] = useState(initialGradient ?? '0');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const update = useUpdateFlowInfo(organizationId, flowId);

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(initialName);
    setDescription(initialDescription ?? '');
    setIcon(initialIcon ?? 'Workflow');
    setGradient(initialGradient ?? '0');
    setErrorMsg(null);
  }, [open, initialName, initialDescription, initialIcon, initialGradient]);

  if (!open) return null;

  const trimmedName = name.trim();
  const canSave = trimmedName.length > 0 && trimmedName.length <= NAME_MAX && !update.isPending;

  async function handleSave() {
    setErrorMsg(null);
    const body = {
      name: trimmedName,
      description: description.length === 0 ? null : description,
      icon,
      gradient,
    };
    try {
      await update.mutateAsync(body);
      onSaved?.(body);
      onClose();
    } catch (err) {
      const ax = err as AxiosError<{ message?: string }>;
      setErrorMsg(ax.response?.data?.message ?? ax.message ?? 'Failed to update flow info.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="flow-info-modal-title"
    >
      <div className="w-full max-w-md rounded-lg bg-background p-5 shadow-lg">
        <h2 id="flow-info-modal-title" className="mb-4 text-lg font-semibold">
          Flow info
        </h2>

        <label className="mb-3 block text-sm">
          <span className="mb-1 block font-medium">Name</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={NAME_MAX}
            autoFocus
            className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </label>

        <label className="mb-3 block text-sm">
          <span className="mb-1 block font-medium">Description</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={DESCRIPTION_MAX}
            rows={4}
            className="w-full resize-y rounded-md border border-border bg-background px-3 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </label>

        <div className="mb-3 space-y-1.5">
          <span className="mb-1 block text-sm font-medium">Icon</span>
          <IconPickerField value={icon} onChange={setIcon} />
        </div>

        <div className="mb-3 space-y-1.5">
          <span className="mb-1 block text-sm font-medium">Color</span>
          <GradientPickerField value={gradient} onChange={setGradient} />
        </div>

        {errorMsg && (
          <p role="alert" className="mb-3 rounded bg-red-50 px-2 py-1 text-sm text-red-900">
            {errorMsg}
          </p>
        )}

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-accent"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            {update.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
