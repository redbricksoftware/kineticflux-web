import { AssistModeENUM } from '@kineticflux/shared-dto/dist/shared/enums/assistMode.enum';

const COPY: Record<AssistModeENUM, string> = {
  [AssistModeENUM.PLATFORM_KEY]: 'use the platform key',
  [AssistModeENUM.ORG_KEY]: 'use your own key',
  [AssistModeENUM.DISABLED]: 'be disabled',
};

interface Props {
  from: AssistModeENUM;
  to: AssistModeENUM;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ModeChangeConfirmModal({ from, to, onConfirm, onCancel }: Props) {
  return (
    <div
      role="dialog"
      aria-label="Confirm Assist mode change"
      className="fixed inset-0 grid place-items-center bg-black/40"
    >
      <div className="bg-white rounded-lg p-6 max-w-md space-y-4">
        <div className="text-base font-semibold">Change Assist mode?</div>
        <div className="text-sm text-zinc-600">
          Assist for this organization will switch from <b>{COPY[from]}</b> to <b>{COPY[to]}</b>.
        </div>
        <div className="flex gap-2 justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded border"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-3 py-1.5 rounded bg-zinc-900 text-white"
            data-testid="confirm-mode-change"
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}
