import { useTranslation } from 'react-i18next';
import type { TemplateScanVerdict } from '@kineticflux/shared-dto/templates/templateScanVerdict';

export function ScanFindings({ verdict }: { verdict: TemplateScanVerdict | null }) {
  const { t } = useTranslation('admin');
  if (!verdict?.findings.length) {
    return <p className="text-muted-fg">{t('communityReview.noFindings')}</p>;
  }
  return (
    <ul className="space-y-1">
      {verdict.findings.map((f, i) => (
        <li key={`${f.code}-${i}`}>
          <span className="font-mono font-medium">{f.code}</span>: {f.detail}
          {f.nodeId && (
            <span className="text-muted-fg"> {t('communityReview.findingNode', { nodeId: f.nodeId })}</span>
          )}
          {f.field && (
            <span className="text-muted-fg"> {t('communityReview.findingField', { field: f.field })}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
