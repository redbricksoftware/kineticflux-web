import { useTranslation } from 'react-i18next';
import type { TierKeyENUM } from '@kineticflux/shared-dto/enums/tierKey.enum';
import { cn } from '@/lib/utils';

export interface TierBadgeProps {
  tier: TierKeyENUM;
  /** Only set when the vertex pinned a specific published version. */
  versionPin?: string;
  className?: string;
}

/**
 * Opaque tier badge — shows the KF tier name (and pinned version, if any) but
 * NEVER the underlying provider/model. Shared by the live canvas node
 * (`ComponentNode`), the read-only snapshot/preview node
 * (`ReadOnlyComponentNode`), and the run-history vertex inspector
 * (`RunSnapshotInspectorPanel`), so the visual + copy stay identical
 * everywhere a tier-routed llm vertex is shown.
 *
 * Always uses the 'canvas' namespace regardless of the host component's own
 * `useTranslation` binding — `input.tier.*` (the tier display names) already
 * lives there as the single source of truth (see `LlmModelSourceConfigPanel`).
 */
export function TierBadge({ tier, versionPin, className }: TierBadgeProps) {
  const { t } = useTranslation('canvas');
  const tierLabel = t(`input.tier.${tier}`);
  const label = versionPin
    ? t('node.tierBadge.labelPinned', { tier: tierLabel, version: versionPin })
    : t('node.tierBadge.labelUnpinned', { tier: tierLabel });
  return (
    <span
      data-testid="tier-badge"
      title={t('node.tierBadge.tooltip', { tier: tierLabel })}
      aria-label={t('node.tierBadge.ariaLabel', { tier: tierLabel })}
      className={cn(
        'inline-flex items-center rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
        className,
      )}
    >
      {label}
    </span>
  );
}
