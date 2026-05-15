import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { TemplateEditorBanner } from './TemplateEditorBanner';

interface Props {
  templateName: string;
  scope: 'PLATFORM' | 'ORG';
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
        <Button variant="link" size="sm" asChild>
          <Link to="/admin/templates">{t('templateEditor.cancel')}</Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!props.canTestRun || props.testRunInFlight}
          onClick={props.onTestRunClick}
        >
          {props.testRunInFlight ? t('templateEditor.testRunning') : t('templateEditor.testRun')}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!props.dirty || props.saving}
          onClick={props.onSaveClick}
        >
          {t('templateEditor.save')}
        </Button>
      </div>
    </div>
  );
}
