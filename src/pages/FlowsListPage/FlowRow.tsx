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
import { IconButton, DangerConfirmDialog, Dropdown, DropdownButton, DropdownMenu, DropdownItem } from '@/components/ui';
import { deriveDriftSeverity } from '@/lib/drift/deriveDriftSeverity';
import { DriftChip } from '@/components/drift/DriftChip';

// ── Types ─────────────────────────────────────────────────────────────────────

interface Props {
  row: FlowRowDTO;
  canEdit: boolean;
  canDelete: boolean;
  drift?: OrgFlowDriftSummaryRow;
}

const MAX_VISIBLE_ICONS = 4;

// ── Component ─────────────────────────────────────────────────────────────────

export function FlowRow({ row, canEdit, canDelete, drift }: Props) {
  const { t } = useTranslation(['flows', 'common']);
  const { t: tComponents } = useTranslation('components');
  const navigate = useNavigate();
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

  function handleDuplicate(e: React.MouseEvent) {
    e.stopPropagation();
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
    } else {
      enableFlow.mutateAsync(row.flowId).catch((err: unknown) => {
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
      className={cn(
        'relative flex items-center justify-between gap-3 rounded-lg border border-border bg-background px-4 py-3 transition-shadow hover:shadow-md',
        !row.isActive && 'opacity-60',
      )}
    >
      <div
        data-testid={`flow-row-${row.flowId}`}
        role="button"
        tabIndex={0}
        onClick={handleRowClick}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          handleRowClick();
        }}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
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
      {row.componentIds.length > 0 && (() => {
        const visibleIds = row.componentIds.slice(0, MAX_VISIBLE_ICONS);
        const hiddenIds = row.componentIds.slice(MAX_VISIBLE_ICONS);
        const hiddenTitles = hiddenIds.map((cid) => {
          const manifest = manifestsById.get(cid);
          return manifest ? translateManifestDisplayName(manifest, tComponents) : cid;
        });
        return (
          <div
            className="hidden shrink-0 items-center gap-1.5 text-muted-foreground sm:flex"
            aria-label={t('flows:row.componentsAriaLabel')}
          >
            {visibleIds.map((cid) => {
              const manifest = manifestsById.get(cid);
              const iconCmp = resolveIcon(manifest?.icon ?? null);
              const title = manifest ? translateManifestDisplayName(manifest, tComponents) : cid;
              return (
                <span key={cid} title={title} aria-hidden="true">
                  {iconCmp ? createElement(iconCmp, { size: 16 }) : null}
                </span>
              );
            })}
            {hiddenIds.length > 0 && (
              <span
                className="rounded bg-muted px-1 py-0.5 text-[10px] font-medium leading-none text-muted-foreground"
                title={hiddenTitles.join(', ')}
              >
                +{hiddenIds.length}
              </span>
            )}
          </div>
        );
      })()}
      </div>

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
          <Dropdown>
            <DropdownButton
              as={IconButton}
              aria-label={t('common:actions.openMenu')}
            >
              <MoreHorizontal data-slot="icon" size={16} aria-hidden="true" />
            </DropdownButton>

            <DropdownMenu anchor="bottom end" className="z-20 min-w-[140px]">
              <DropdownItem
                onClick={(e) => {
                  e.stopPropagation();
                  setEditInfoOpen(true);
                }}
              >
                {t('flows:row.menu.editInfo')}
              </DropdownItem>
              <DropdownItem
                onClick={handleDuplicate}
                disabled={duplicateFlow.isPending}
              >
                {duplicateFlow.isPending ? t('common:status.loading') : t('flows:row.menu.duplicate')}
              </DropdownItem>
              <DropdownItem
                onClick={handleMenuAction}
                disabled={disableFlow.isPending || enableFlow.isPending}
              >
                {(disableFlow.isPending || enableFlow.isPending)
                  ? t('common:status.loading')
                  : row.isActive ? t('flows:row.menu.disable') : t('flows:row.menu.enable')}
              </DropdownItem>
              {canDelete && (
                <DropdownItem
                  onClick={(e) => {
                    e.stopPropagation();
                    setDeleteOpen(true);
                  }}
                  className="text-destructive! data-focus:bg-destructive! data-focus:text-white!"
                >
                  {t('flows:row.menu.delete')}
                </DropdownItem>
              )}
            </DropdownMenu>
          </Dropdown>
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
