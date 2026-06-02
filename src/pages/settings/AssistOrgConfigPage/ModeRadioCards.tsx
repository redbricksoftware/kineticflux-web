import { useTranslation } from 'react-i18next';
import { AssistModeENUM } from '@kineticflux/shared-dto/enums/assistMode.enum';

const ORDERED: AssistModeENUM[] = [
  AssistModeENUM.PLATFORM_KEY,
  AssistModeENUM.ORG_KEY,
  AssistModeENUM.DISABLED,
];

const RANK: Record<AssistModeENUM, number> = {
  [AssistModeENUM.DISABLED]: 0,
  [AssistModeENUM.ORG_KEY]: 1,
  [AssistModeENUM.PLATFORM_KEY]: 2,
};

interface Props {
  current: AssistModeENUM;
  selected: AssistModeENUM;
  onSelect: (mode: AssistModeENUM) => void;
  isPlatformAdmin: boolean;
}

export function ModeRadioCards({ current, selected, onSelect, isPlatformAdmin }: Props) {
  const { t } = useTranslation('settings');

  const modeLabels: Record<AssistModeENUM, { title: string; subtitle: string }> = {
    [AssistModeENUM.PLATFORM_KEY]: {
      title: t('assist.orgConfig.mode.platformKey.title'),
      subtitle: t('assist.orgConfig.mode.platformKey.subtitle'),
    },
    [AssistModeENUM.ORG_KEY]: {
      title: t('assist.orgConfig.mode.orgKey.title'),
      subtitle: t('assist.orgConfig.mode.orgKey.subtitle'),
    },
    [AssistModeENUM.DISABLED]: {
      title: t('assist.orgConfig.mode.disabled.title'),
      subtitle: t('assist.orgConfig.mode.disabled.subtitle'),
    },
  };

  return (
    <div className="grid grid-cols-3 gap-3">
      {ORDERED.map((mode) => {
        const ascent = RANK[mode] > RANK[current];
        const disabled = ascent && !isPlatformAdmin;
        const isSelected = selected === mode;
        return (
          // eslint-disable-next-line no-restricted-syntax -- selectable card with disabled state; no Catalyst intent equivalent for mode-selection cards
          <button
            type="button"
            key={mode}
            data-testid={`mode-card-${mode}`}
            disabled={disabled}
            title={disabled ? t('assist.orgConfig.mode.adminOnly') : ''}
            onClick={() => onSelect(mode)}
            className={`text-left rounded-lg border px-3 py-3 ${
              isSelected ? 'border-zinc-900 ring-2 ring-zinc-900' : 'border-zinc-200'
            } ${disabled ? 'opacity-40 cursor-not-allowed' : 'hover:border-zinc-400'}`}
          >
            <div className="font-medium text-sm">{modeLabels[mode].title}</div>
            <div className="text-xs text-zinc-500 mt-1">{modeLabels[mode].subtitle}</div>
          </button>
        );
      })}
    </div>
  );
}
