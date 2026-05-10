import { Link } from 'react-router';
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
  const status = props.saving ? 'Saving…' : props.dirty ? 'Unsaved changes' : 'Saved';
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
          <Link to="/admin/templates">Cancel</Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!props.canTestRun || props.testRunInFlight}
          onClick={props.onTestRunClick}
        >
          {props.testRunInFlight ? 'Running…' : 'Test run'}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!props.dirty || props.saving}
          onClick={props.onSaveClick}
        >
          Save
        </Button>
      </div>
    </div>
  );
}
