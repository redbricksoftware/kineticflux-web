import { useTranslation } from 'react-i18next';
import { RESERVED_NOW_REF } from '@kineticflux/shared-dto/template-expressions/date-presets';
import { decodeTemplate, type DecodedSegment } from '../templateHighlight';

interface Props {
  literal: string;
  nodeDisplayName: (nodeId: string) => string;
}

function Chip({ nodeId, nodeName, path, defaultValue, dateArgs }: { nodeId: string; nodeName: string; path: string; defaultValue?: string; dateArgs?: readonly string[] }) {
  const { t } = useTranslation('template-picker');
  // Only the reserved `now` token renders as a bare node name — every other
  // ref (even one with an empty path, e.g. `{{someNode}}`) renders through
  // chip_label/chip_label_with_default exactly as it always has.
  const base = nodeId === RESERVED_NOW_REF
    ? nodeName
    : (defaultValue ? t('chip_label_with_default', { nodeName, path, defaultValue }) : t('chip_label', { nodeName, path }));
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
            nodeId={seg.nodeId}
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
