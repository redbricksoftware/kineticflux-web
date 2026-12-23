import { useTranslation } from 'react-i18next';
import { showHiddenCharacters } from '@/lib/hiddenCharacters';
import type { TemplateScanVerdict } from '@kineticflux/shared-dto/templates/templateScanVerdict';

export function ScanFindings({ verdict }: { verdict: TemplateScanVerdict | null }) {
  const { t } = useTranslation('admin');
  // Not the same as a scan that found nothing: it is still going on, or it failed (web-031-03).
  if (!verdict) return <p className="font-medium text-amber-700 dark:text-amber-400">{t('communityReview.noVerdict')}</p>;
  if (!verdict.findings.length) {
    return <p className="text-muted-fg">{t('communityReview.noFindings')}</p>;
  }
  return (
    <ul className="space-y-1 wrap-anywhere">
      {verdict.findings.map((f, i) => (
        <li key={`${f.code}-${i}`}>
          <span className="font-mono font-medium">{f.code}</span>: {showHiddenCharacters(f.detail)}
          {f.nodeId && (
            <span className="text-muted-fg"> {t('communityReview.findingNode', { nodeId: showHiddenCharacters(f.nodeId) })}</span>
          )}
          {f.field && (
            <span className="text-muted-fg"> {t('communityReview.findingField', { field: showHiddenCharacters(f.field) })}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
