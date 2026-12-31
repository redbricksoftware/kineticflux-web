import { createElement, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { refusalReasonOf } from '@/lib/httpError';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import type { FlowRowDTO } from '@kineticflux/shared-dto/runs/flow.entity';
import type { OrgFlowDriftSummaryRow } from '@kineticflux/shared-dto/components/component-drift.dto';
import { cn } from '@/lib/utils';
import { resolveIcon } from '@/lib/resolveIcon';
import { client } from '@/api/client';
import { flowsQueryKey } from '@/api/flows/useListFlows';
import { orgFlowDriftSummaryQueryKey } from '@/api/flows/useOrgFlowDriftSummary';
import { useDisableFlow } from '@/api/flows/useDisableFlow';
import { useEnableFlow } from '@/api/flows/useEnableFlow';
import { useDuplicateFlow } from '@/api/flows/useDuplicateFlow';
import { useAlertStore } from '@/stores/alertStore';
import { FlowInfoModal } from '@/modals/FlowInfoModal/FlowInfoModal';
import { resolveGradient } from '@/lib/gradients';
import { useManifests } from '@/hooks/useComponentManifests';
import { translateManifestDisplayName } from '@/hooks/useTranslatedManifests';
import { IconButton, DangerConfirmDialog } from '@/components/ui';
import { deriveDriftSeverity } from '@/lib/drift/deriveDriftSeverity';
import { DriftChip } from '@/components/drift/DriftChip';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Props {
  row: FlowRowDTO;
  canEdit: boolean;
  canDelete: boolean;
  drift?: OrgFlowDriftSummaryRow;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function FlowRow({ row, canEdit, canDelete, drift }: Props) {
  const { t } = useTranslation(['flows', 'common']);
  const { t: tComponents } = useTranslation('components');
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [editInfoOpen, setEditInfoOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const pushAlert = useAlertStore((s) => s.push);
  const qc = useQueryClient();

  const disableFlow = useDisableFlow(row.organizationId);
  const enableFlow = useEnableFlow(row.organizationId);
  const duplicateFlow = useDuplicateFlow(row.organizationId);

  const deleteFlow = useMutation({
    mutationFn: async () => {
      await client.delete(`/organizations/${row.organizationId}/flows/${row.flowId}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: flowsQueryKey(row.organizationId) });
      qc.invalidateQueries({ queryKey: orgFlowDriftSummaryQueryKey(row.organizationId) });
      pushAlert({ variant: 'success', title: t('flows:row.deleteModal.success') });
      setDeleteOpen(false);
    },
    onError: (err) => {
      pushAlert({ variant: 'error', title: t('flows:row.deleteModal.error'), description: refusalReasonOf(err, t) });
    },
  });

  // web-bug-3: FlowRow only needs an icon (untranslated) + a translated tooltip
  // label per rendered component — NOT a full translated manifest for all ~726
  // components in the catalog. useTranslatedManifests() translates every input/
  // output/displayName of every manifest on every render of every row (179
  // rows × 726 manifests ≈ 130k translateManifest calls on mount). useManifests()
  // is the shared untranslated map; translateManifestDisplayName() below
  // translates just the one field actually rendered (the tooltip), only for the
  // handful of componentIds this row shows.
  const manifestsById = useManifests();

  function handleRowClick() {
    navigate(`/flows/${row.flowId}`);
  }

  function handleMenuToggle(e: React.MouseEvent) {
    e.stopPropagation();
    setMenuOpen((prev) => !prev);
  }

  function handleDuplicate(e: React.MouseEvent) {
    e.stopPropagation();
    setMenuOpen(false);
    duplicateFlow
      .mutateAsync(row.flowId)
      .then(() => pushAlert({ variant: 'success', title: t('flows:row.duplicateSuccess') }))
      .catch((err: unknown) => pushAlert({ variant: 'error', title: t('flows:row.duplicateError'), description: refusalReasonOf(err, t) }));
  }

  function handleMenuAction(e: React.MouseEvent) {
    e.stopPropagation();
    if (row.isActive) {
      // Disable is destructive enough to warrant a confirm — easy to mis-click
      // on a real flow (per meta task #26). Enable is purely additive so it
      // doesn't need one.
      setDisableOpen(true);
      setMenuOpen(false);
    } else {
      enableFlow.mutateAsync(row.flowId).then(() => setMenuOpen(false)).catch((err: unknown) => {
        setMenuOpen(false);
        pushAlert({ variant: 'error', title: t('flows:row.enableError'), description: refusalReasonOf(err, t) });
      });
    }
  }

  const driftSeverity = drift ? deriveDriftSeverity(drift) : { severity: 'none' as const, count: 0 };
  const driftLabel =
    driftSeverity.severity === 'breaking'
      ? t('flows:drift.breaking')
      : driftSeverity.severity === 'updates'
        ? t('flows:drift.updates')
        : t('flows:drift.publishPending');

  return (
    <div
      data-testid={`flow-row-${row.flowId}`}
      role="button"
      tabIndex={0}
      onClick={handleRowClick}
      onKeyDown={(e) => {
        // Keys pressed in the menu or in a dialog of the row arrive here too.
        if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        handleRowClick();
      }}
      className={cn(
        'relative flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border bg-background px-4 py-3 transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        !row.isActive && 'opacity-60',
      )}
    >
      {/* Icon swatch */}
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-white ${resolveGradient(row.gradient)}`}
        aria-hidden="true"
      >
        {(() => {
          const iconCmp = resolveIcon(row.icon) ?? resolveIcon('Workflow');
          return iconCmp ? createElement(iconCmp, { size: 16 }) : null;
        })()}
      </div>

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate font-medium leading-tight" title={row.name}>{row.name}</span>
          {!row.isActive && (
            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
              {t('common:status.disabled')}
            </span>
          )}
          {driftSeverity.severity !== 'none' && (
            <DriftChip severity={driftSeverity.severity} count={driftSeverity.count} label={driftLabel} />
          )}
        </div>
        {row.description !== null && (
          <span className="text-sm text-muted-foreground line-clamp-1">{row.description}</span>
        )}
      </div>

      {/* Component icon strip — right-aligned, between content and menu */}
      {row.componentIds.length > 0 && (
        <div
          className="flex shrink-0 items-center gap-1.5 text-muted-foreground"
          aria-label={t('flows:row.componentsAriaLabel')}
        >
          {row.componentIds.map((cid) => {
            const manifest = manifestsById.get(cid);
            const iconCmp = resolveIcon(manifest?.icon ?? null);
            const title = manifest ? translateManifestDisplayName(manifest, tComponents) : cid;
            return (
              <span key={cid} title={title} aria-hidden="true">
                {iconCmp ? createElement(iconCmp, { size: 16 }) : null}
              </span>
            );
          })}
        </div>
      )}

      {/* Edit info modal */}
      <div onClick={(e) => e.stopPropagation()}>
        <FlowInfoModal
          open={editInfoOpen}
          organizationId={row.organizationId}
          flowId={row.flowId}
          initialName={row.name}
          initialDescription={row.description}
          initialIcon={row.icon}
          initialGradient={row.gradient}
          onClose={() => setEditInfoOpen(false)}
        />
      </div>

      {/* Menu */}
      {canEdit && (
        <div
          className="relative shrink-0"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <IconButton
            aria-label={t('common:actions.openMenu')}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={handleMenuToggle}
          >
            <MoreHorizontal data-slot="icon" size={16} aria-hidden="true" />
          </IconButton>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-10 mt-1 min-w-[120px] rounded-md border border-border bg-background py-1 shadow-md"
            >
              {/* eslint-disable-next-line no-restricted-syntax -- role="menuitem" inside a custom dropdown; no intent-button maps to a native ARIA menu item */}
              <button
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  setEditInfoOpen(true);
                }}
                className="w-full px-3 py-1.5 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {t('flows:row.menu.editInfo')}
              </button>
              {/* eslint-disable-next-line no-restricted-syntax -- role="menuitem" inside a custom dropdown; no intent-button maps to a native ARIA menu item */}
              <button
                type="button"
                role="menuitem"
                onClick={handleDuplicate}
                disabled={duplicateFlow.isPending}
                className="w-full px-3 py-1.5 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {duplicateFlow.isPending ? t('common:status.loading') : t('flows:row.menu.duplicate')}
              </button>
              {/* eslint-disable-next-line no-restricted-syntax -- role="menuitem" inside a custom dropdown; no intent-button maps to a native ARIA menu item */}
              <button
                type="button"
                role="menuitem"
                onClick={handleMenuAction}
                disabled={disableFlow.isPending || enableFlow.isPending}
                className="w-full px-3 py-1.5 text-left text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {(disableFlow.isPending || enableFlow.isPending)
                  ? t('common:status.loading')
                  : row.isActive ? t('flows:row.menu.disable') : t('flows:row.menu.enable')}
              </button>
              {canDelete && (
                // eslint-disable-next-line no-restricted-syntax -- role="menuitem" inside a custom dropdown; no intent-button maps to a native ARIA menu item
                <button
                  type="button"
                  role="menuitem"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    setDeleteOpen(true);
                  }}
                  className="w-full px-3 py-1.5 text-left text-sm text-destructive hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {t('flows:row.menu.delete')}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Delete confirmation dialog */}
      <div onClick={(e) => e.stopPropagation()}>
        <DangerConfirmDialog
          open={deleteOpen}
          onClose={() => setDeleteOpen(false)}
          onConfirm={() => deleteFlow.mutate()}
          title={t('flows:row.deleteModal.title', { name: row.name })}
          description={t('flows:row.deleteModal.body')}
          confirmLabel={deleteFlow.isPending ? t('common:actions.deleting') : t('flows:row.deleteModal.confirm')}
          cancelLabel={t('flows:row.deleteModal.cancel')}
          busy={deleteFlow.isPending}
        />
      </div>

      {/* Disable confirmation dialog */}
      <div onClick={(e) => e.stopPropagation()}>
        <DangerConfirmDialog
          open={disableOpen}
          onClose={() => setDisableOpen(false)}
          onConfirm={() => {
            setDisableOpen(false);
            disableFlow.mutateAsync(row.flowId).catch((err: unknown) =>
              pushAlert({ variant: 'error', title: t('flows:row.disableError'), description: refusalReasonOf(err, t) }),
            );
          }}
          title={t('flows:row.disableModal.title', { name: row.name })}
          description={t('flows:row.disableConfirm', { name: row.name })}
          confirmLabel={t('flows:row.disableModal.confirm')}
          cancelLabel={t('flows:row.disableModal.cancel')}
        />
      </div>
    </div>
  );
}
