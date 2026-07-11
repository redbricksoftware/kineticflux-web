import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { TemplateScopeENUM } from '@kineticflux/shared-dto/enums/templateScope.enum';
import { SaveButton, SecondaryButton, CancelButton } from '@/components/ui';
import { TemplateEditorBanner } from './TemplateEditorBanner';

interface Props {
  templateName: string;
  scope: TemplateScopeENUM;
  orgName: string | null;
  dirty: boolean;
  saving: boolean;
  testRunInFlight: boolean;
  canTestRun: boolean;
  onSaveClick: () => void;
  onTestRunClick: () => void;
}

export function TemplateEditorToolbar(props: Props) {
  const { t } = useTranslation('admin');
  const navigate = useNavigate();
  const status = props.saving
    ? t('templateEditor.status.saving')
    : props.dirty
      ? t('templateEditor.status.unsaved')
      : t('templateEditor.status.saved');
  return (
    <div className="flex items-center gap-3 border-b border-zinc-200 px-4 py-2">
      <TemplateEditorBanner
        name={props.templateName}
        scope={props.scope}
        orgName={props.orgName}
      />
      <div className="ml-auto flex items-center gap-2">
        <span className="text-xs text-zinc-500">{status}</span>
        <CancelButton type="button" onClick={() => void navigate('/admin/templates')}>
          {t('templateEditor.cancel')}
        </CancelButton>
        <SecondaryButton
          type="button"
          disabled={!props.canTestRun || props.testRunInFlight}
          onClick={props.onTestRunClick}
        >
          {props.testRunInFlight ? t('templateEditor.testRunning') : t('templateEditor.testRun')}
        </SecondaryButton>
        <SaveButton
          type="button"
          disabled={!props.dirty || props.saving}
          onClick={props.onSaveClick}
        >
          {t('templateEditor.save')}
        </SaveButton>
      </div>
    </div>
  );
}
