import { AssistModeENUM } from '@kineticflux/shared-dto/dist/shared/enums/assistMode.enum';

const RANK: Record<AssistModeENUM, number> = {
  [AssistModeENUM.DISABLED]: 0,
  [AssistModeENUM.ORG_KEY]: 1,
  [AssistModeENUM.PLATFORM_KEY]: 2,
};

const COPY: Record<AssistModeENUM, { title: string; subtitle: string }> = {
  [AssistModeENUM.PLATFORM_KEY]: {
    title: 'Use platform key',
    subtitle: 'Assist runs on the key configured by the platform admin.',
  },
  [AssistModeENUM.ORG_KEY]: {
    title: 'Use our own key',
    subtitle: 'Assist runs on a key you provide for this organization.',
  },
  [AssistModeENUM.DISABLED]: {
    title: 'Disabled',
    subtitle: 'Assist is turned off for this organization.',
  },
};

interface Props {
  current: AssistModeENUM;
  selected: AssistModeENUM;
  onSelect: (mode: AssistModeENUM) => void;
  isPlatformAdmin: boolean;
}

export function ModeRadioCards({ current, selected, onSelect, isPlatformAdmin }: Props) {
  const ordered: AssistModeENUM[] = [
    AssistModeENUM.PLATFORM_KEY,
    AssistModeENUM.ORG_KEY,
    AssistModeENUM.DISABLED,
  ];

  return (
    <div className="grid grid-cols-3 gap-3">
      {ordered.map((mode) => {
        const ascent = RANK[mode] > RANK[current];
        const disabled = ascent && !isPlatformAdmin;
        const isSelected = selected === mode;
        return (
          <button
            type="button"
            key={mode}
            data-testid={`mode-card-${mode}`}
            disabled={disabled}
            title={
              disabled
                ? 'Only a platform admin can re-enable Assist or switch back to the platform key.'
                : ''
            }
            onClick={() => onSelect(mode)}
            className={`text-left rounded-lg border px-3 py-3 ${
              isSelected ? 'border-zinc-900 ring-2 ring-zinc-900' : 'border-zinc-200'
            } ${disabled ? 'opacity-40 cursor-not-allowed' : 'hover:border-zinc-400'}`}
          >
            <div className="font-medium text-sm">{COPY[mode].title}</div>
            <div className="text-xs text-zinc-500 mt-1">{COPY[mode].subtitle}</div>
          </button>
        );
      })}
    </div>
  );
}
