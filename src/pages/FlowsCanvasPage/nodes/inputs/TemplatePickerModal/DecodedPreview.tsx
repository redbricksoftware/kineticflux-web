import { useTranslation } from 'react-i18next';
import { decodeTemplate, type DecodedSegment } from '../templateHighlight';

interface Props {
  literal: string;
  nodeDisplayName: (nodeId: string) => string;
}

function Chip({ nodeName, path, defaultValue, dateArgs }: { nodeName: string; path: string; defaultValue?: string; dateArgs?: readonly string[] }) {
  const { t } = useTranslation('template-picker');
  const base = path
    ? (defaultValue ? t('chip_label_with_default', { nodeName, path, defaultValue }) : t('chip_label', { nodeName, path }))
    : nodeName; // path-less chip: the reserved `now` token
  const label = dateArgs ? t('chip_label_with_date', { base, format: dateArgs.join(', ') }) : base;
  return (
    <span
      title={label}
      className="inline-flex items-center rounded px-1 py-0.5 text-[10px] bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 font-medium"
    >
      [{label}]
    </span>
  );
}

export function DecodedPreview({ literal, nodeDisplayName }: Props) {
  const segments: DecodedSegment[] = decodeTemplate(literal, nodeDisplayName);

  if (segments.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-0.5 mt-0.5 text-[10px] text-muted-fg">
      {segments.map((seg, i) => {
        if (seg.kind === 'text') {
          return seg.text ? <span key={i}>{seg.text}</span> : null;
        }
        return (
          <Chip
            key={i}
            nodeName={seg.nodeName}
            path={seg.path}
            defaultValue={seg.defaultValue}
            dateArgs={seg.dateArgs}
          />
        );
      })}
    </div>
  );
}
