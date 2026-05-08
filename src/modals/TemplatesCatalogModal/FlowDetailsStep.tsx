import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import IconPickerField from '@/components/common/IconPickerField';
import GradientPickerField from '@/components/common/GradientPickerField';

export interface FlowDetailsForm {
  name: string;
  description: string;
  icon: string;
  gradient: string;
}

export interface FlowDetailsStepProps {
  initial: FlowDetailsForm;
  submitting: boolean;
  onBack: () => void;
  onCreate: (form: FlowDetailsForm) => void;
  onCreateWithAssist: (form: FlowDetailsForm) => void;
}

export function FlowDetailsStep({
  initial,
  submitting,
  onBack,
  onCreate,
  onCreateWithAssist,
}: FlowDetailsStepProps) {
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [icon, setIcon] = useState(initial.icon);
  const [gradient, setGradient] = useState(initial.gradient);

  const nameRef = useRef<HTMLInputElement>(null);

  // Auto-focus and select prefilled name so user can accept or instantly retype.
  useEffect(() => {
    nameRef.current?.focus();
    if (initial.name.length > 0) nameRef.current?.select();
  }, [initial.name]);

  const trimmed = name.trim();
  const canSubmit = trimmed.length > 0 && !submitting;

  function buildForm(): FlowDetailsForm {
    return {
      name: trimmed,
      description: description.trim(),
      icon,
      gradient,
    };
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto px-5 py-5">
        <h2 className="mb-4 text-base font-semibold">Flow details</h2>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="flow-details-name">
              Name <span aria-hidden="true">*</span>
            </Label>
            <Input
              id="flow-details-name"
              ref={nameRef}
              maxLength={255}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My flow"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="flow-details-description">Description</Label>
            <Textarea
              id="flow-details-description"
              maxLength={1000}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
            />
          </div>

          <div className="space-y-1.5">
            <Label>Icon</Label>
            <IconPickerField value={icon} onChange={setIcon} />
          </div>

          <div className="space-y-1.5">
            <Label>Color</Label>
            <GradientPickerField value={gradient} onChange={setGradient} />
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border bg-background px-4 py-3">
        <Button type="button" variant="outline" onClick={onBack} disabled={submitting}>
          Back
        </Button>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!canSubmit}
            onClick={() => onCreateWithAssist(buildForm())}
          >
            <Sparkles size={16} aria-hidden="true" className="mr-1.5" />
            Build with Assist
          </Button>
          <Button
            type="button"
            disabled={!canSubmit}
            onClick={() => onCreate(buildForm())}
          >
            {submitting ? 'Creating…' : 'Create'}
          </Button>
        </div>
      </div>
    </div>
  );
}
