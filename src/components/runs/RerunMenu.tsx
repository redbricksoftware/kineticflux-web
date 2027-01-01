import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Loader2, Play } from 'lucide-react';
import type { RerunInputModeENUM, RerunVersionModeENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import type { RerunAction, RerunActions } from '@/api/runs/deriveRerunActions';
import { SecondaryButton, IconButton, Dropdown, DropdownButton, DropdownMenu, DropdownItem } from '@/components/ui';
import { RerunVersionDialog, type RerunVersionInfo } from './RerunVersionDialog';

export interface RerunRequestBody {
  inputMode: RerunInputModeENUM;
  versionMode?: RerunVersionModeENUM;
}

export interface RerunMenuProps {
  /** Non-null derivation from deriveRerunActions — the caller hides this
   *  component entirely when deriveRerunActions returns null. */
  actions: RerunActions;
  /** True while a rerun request is in flight — disables the trigger and swaps
   *  the icon for a spinner. */
  busy?: boolean;
  versionInfo?: RerunVersionInfo;
  onRerun: (body: RerunRequestBody) => void;
}

/**
 * Split-button rerun trigger (spec 2026-07-18-rerun-ux §web). The primary
 * segment fires the first enabled action; when there is more than one action
 * a chevron opens a menu listing all of them (disabled ones show their
 * reason as a title tooltip). When `needsVersionChoice` is set, choosing any
 * action first opens RerunVersionDialog instead of firing immediately.
 */
export function RerunMenu({ actions, busy = false, versionInfo, onRerun }: RerunMenuProps) {
  const { t } = useTranslation(['runs', 'common']);
  // The action awaiting a version choice; null when no dialog is open.
  const [pendingAction, setPendingAction] = useState<RerunAction | null>(null);

  const list = actions.actions;
  const primary = list.find((a) => !a.disabled) ?? list[0];

  if (!primary) return null;

  function choose(action: RerunAction) {
    if (busy || action.disabled) return;
    if (actions.needsVersionChoice) {
      setPendingAction(action);
    } else {
      onRerun({ inputMode: action.inputMode });
    }
  }

  function handleVersionChoice(versionMode: RerunVersionModeENUM) {
    if (!pendingAction) return;
    onRerun({ inputMode: pendingAction.inputMode, versionMode });
    setPendingAction(null);
  }

  const icon = busy ? <Loader2 size={11} className="animate-spin" /> : <Play size={11} />;

  return (
    <>
      <div className="inline-flex shrink-0 items-center gap-0.5">
        <SecondaryButton
          disabled={busy || primary.disabled}
          title={!primary.disabled || !primary.disabledReasonKey ? undefined : t(primary.disabledReasonKey)}
          onClick={() => choose(primary)}
          className="whitespace-nowrap"
        >
          {icon}
          {t(`runs:rerun.action.${primary.key}`)}
        </SecondaryButton>

        {/* Single-action case renders as a plain button (no chevron) — a menu
            with exactly one item duplicates the primary segment for no benefit. */}
        {list.length > 1 && (
          <Dropdown>
            <DropdownButton as={IconButton} aria-label={t('runs:rerun.moreOptions')} disabled={busy}>
              <ChevronDown data-slot="icon" size={12} />
            </DropdownButton>
            <DropdownMenu anchor="bottom end">
              {list.map((action) => (
                <DropdownItem
                  key={action.key}
                  disabled={action.disabled}
                  title={!action.disabled || !action.disabledReasonKey ? undefined : t(action.disabledReasonKey)}
                  onClick={() => choose(action)}
                >
                  {t(`runs:rerun.action.${action.key}`)}
                </DropdownItem>
              ))}
            </DropdownMenu>
          </Dropdown>
        )}
      </div>

      <RerunVersionDialog
        open={pendingAction !== null}
        canRunLatest={actions.canRunLatest}
        pendingInputMode={pendingAction?.inputMode ?? null}
        flowRequiresInputOriginal={actions.flowRequiresInputOriginal}
        versionInfo={versionInfo}
        onCancel={() => setPendingAction(null)}
        onChoose={handleVersionChoice}
      />
    </>
  );
}
