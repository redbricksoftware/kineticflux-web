import { useTranslation } from 'react-i18next';

/** svc puts the inputs of a run behind the sentence, as JSON. A long one is cut off, and then it is no JSON. */
const INPUTS = ' Inputs: ';

function readable(json: string): string {
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
}

/** What a confirmation asks for. Everything that svc wrote is shown: the person decides by it. */
export function ConfirmationDetail({ detail }: { detail: string }) {
  const { t } = useTranslation('assist');
  const at = detail.indexOf(`${INPUTS}{`);
  const sentence = at < 0 ? detail : detail.slice(0, at);
  return (
    <div className="mb-3 text-xs break-words text-muted-fg">
      <div>{sentence}</div>
      {at >= 0 && (
        <>
          <div className="mt-2 font-medium">{t('panel.confirmation.inputs')}</div>
          <pre
            aria-label={t('panel.confirmation.inputs')}
            // It scrolls, so the keyboard has to reach it
            tabIndex={0}
            role="region"
            className="mt-1 max-h-60 overflow-auto rounded border border-border bg-muted/40 p-2 font-mono whitespace-pre-wrap text-fg"
          >
            {readable(detail.slice(at + INPUTS.length))}
          </pre>
        </>
      )}
    </div>
  );
}
