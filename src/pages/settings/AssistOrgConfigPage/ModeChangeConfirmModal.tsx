import { useTranslation, Trans } from 'react-i18next';
import { AssistModeENUM } from '@kineticflux/shared-dto/enums/assistMode.enum';
import { ConfirmDialog } from '@/components/ui';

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
    <ConfirmDialog
      open
      onClose={onCancel}
      onConfirm={onConfirm}
      title={t('assist.orgConfig.confirm.title')}
      description={
        <Trans
          ns="settings"
          i18nKey="assist.orgConfig.confirm.body"
          values={{ from: modeNames[from], to: modeNames[to] }}
          components={{ bold: <b /> }}
        />
      }
      confirmLabel={t('assist.orgConfig.confirm.confirm')}
      cancelLabel={t('assist.orgConfig.confirm.cancel')}
    />
  );
}
