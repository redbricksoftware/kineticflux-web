import { useTranslation, Trans } from 'react-i18next';
import { AssistModeENUM } from '@kineticflux/shared-dto/dist/shared/enums/assistMode.enum';

interface Props {
  from: AssistModeENUM;
  to: AssistModeENUM;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ModeChangeConfirmModal({ from, to, onConfirm, onCancel }: Props) {
  const { t } = useTranslation('settings');

  const modeNames: Record<AssistModeENUM, string> = {
    [AssistModeENUM.PLATFORM_KEY]: t('assist.orgConfig.confirm.modeName.platformKey'),
    [AssistModeENUM.ORG_KEY]: t('assist.orgConfig.confirm.modeName.orgKey'),
    [AssistModeENUM.DISABLED]: t('assist.orgConfig.confirm.modeName.disabled'),
  };

  return (
    <div
      role="dialog"
      aria-label={t('assist.orgConfig.confirm.ariaLabel')}
      className="fixed inset-0 grid place-items-center bg-black/40"
    >
      <div className="bg-white rounded-lg p-6 max-w-md space-y-4">
        <div className="text-base font-semibold">{t('assist.orgConfig.confirm.title')}</div>
        <div className="text-sm text-zinc-600">
          <Trans
            ns="settings"
            i18nKey="assist.orgConfig.confirm.body"
            values={{ from: modeNames[from], to: modeNames[to] }}
            components={{ bold: <b /> }}
          />
        </div>
        <div className="flex gap-2 justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded border"
          >
            {t('assist.orgConfig.confirm.cancel')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-3 py-1.5 rounded bg-zinc-900 text-white"
            data-testid="confirm-mode-change"
          >
            {t('assist.orgConfig.confirm.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
