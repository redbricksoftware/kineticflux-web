import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { refusalReasonOf } from '@/lib/httpError';
import { useNavigate } from 'react-router';
import {
  Input,
  Field,
  Select,
  Switch,
  CancelButton,
  PrimaryButton,
  DeleteButton,
} from '@/components/ui';
import { useUpdateFlow } from '@/api/flows/useUpdateFlow';
import { useDeleteFlow } from '@/api/flows/useDeleteFlow';
import { useAlertStore } from '@/stores/alertStore';
import { useAuthStore } from '@/auth/authStore';
import { useAssistAvailability } from '@/hooks/useAssistAvailability';
import { PermissionENUM } from '@kineticflux/shared-dto/enums/index';
import type { UpdateFlowDTO } from '@kineticflux/shared-dto/runs/flow.entity';
import { DeleteFlowDialog } from './DeleteFlowDialog';

export interface SettingsTabProps {
  organizationId: string;
  flowId: string;
  flowName: string;
  flowFailureContact: string | null;
  /** AUTODIAG Task 8 — per-flow auto-diagnose opt-in (default off). */
  autoDiagnoseEnabled: boolean;
  /** Allowed values: 1 | 6 | 24 (hours). */
  autoDiagnoseCooldownHours: number;
}

const COOLDOWN_HOURS_OPTIONS = [1, 6, 24] as const;

export function SettingsTab({
  organizationId,
  flowId,
  flowName,
  flowFailureContact,
  autoDiagnoseEnabled: initialAutoDiagnoseEnabled,
  autoDiagnoseCooldownHours: initialAutoDiagnoseCooldownHours,
}: SettingsTabProps) {
  const { t } = useTranslation('canvas');
  const navigate = useNavigate();
  const [value, setValue] = useState(flowFailureContact ?? '');
  const [autoDiagnoseEnabled, setAutoDiagnoseEnabled] = useState(initialAutoDiagnoseEnabled);
  const [autoDiagnoseCooldownHours, setAutoDiagnoseCooldownHours] = useState(initialAutoDiagnoseCooldownHours);
  // What svc has, as far as this tab knows: the seed, then what was saved here. The seed can be a
  // placeholder default (`flow` still loading, or a stale query cache), so Save
  // must PATCH these fields only when the user actually moved them away from it.
  const [savedAutoDiagnose, setSavedAutoDiagnose] = useState(() => ({
    enabled: initialAutoDiagnoseEnabled,
    cooldownHours: initialAutoDiagnoseCooldownHours,
  }));
  const [deleteOpen, setDeleteOpen] = useState(false);
  const updateFlow = useUpdateFlow(organizationId, flowId);
  const deleteFlow = useDeleteFlow(organizationId, flowId);
  const pushAlert = useAlertStore((s) => s.push);
  const canDelete = useAuthStore((s) => s.hasPermission(organizationId, PermissionENUM.FLOW_DELETE));
  const { available: assistAvailable } = useAssistAvailability(organizationId, 'org');

  async function onSave() {
    const trimmed = value.trim();
    const next: string | null = trimmed === '' ? null : trimmed;
    if (next !== null && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next)) {
      pushAlert({ variant: 'error', title: t('settings.tab.settings.invalidEmail') });
      return;
    }
    const body: UpdateFlowDTO = { flowFailureContact: next };
    if (autoDiagnoseEnabled !== savedAutoDiagnose.enabled) {
      body.autoDiagnoseEnabled = autoDiagnoseEnabled;
    }
    if (autoDiagnoseCooldownHours !== savedAutoDiagnose.cooldownHours) {
      body.autoDiagnoseCooldownHours = autoDiagnoseCooldownHours;
    }
    try {
      await updateFlow.mutateAsync(body);
      setSavedAutoDiagnose({ enabled: autoDiagnoseEnabled, cooldownHours: autoDiagnoseCooldownHours });
      pushAlert({ variant: 'success', title: t('settings.tab.settings.saved') });
    } catch (e: unknown) {
      const msg =
        (e as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        t('settings.tab.settings.saveError');
      pushAlert({ variant: 'error', title: msg });
    }
  }

  async function onDeleteConfirm() {
    try {
      await deleteFlow.mutateAsync();
      pushAlert({ variant: 'success', title: t('settings.tab.settings.deleteModal.deleted') });
      setDeleteOpen(false);
      void navigate('/flows');
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if (status === 404) {
        // Already gone — treat as success
        pushAlert({ variant: 'success', title: t('settings.tab.settings.deleteModal.deleted') });
        setDeleteOpen(false);
        void navigate('/flows');
      } else {
        pushAlert({ variant: 'error', title: t('settings.tab.settings.deleteModal.errorGeneric'), description: refusalReasonOf(e, t) });
      }
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-fg">
        {t('settings.tab.settings.header')}{' '}
        <strong>{t('settings.tab.settings.emailWarning')}</strong>
      </p>

      <Field>
        <label htmlFor="flow-failure-contact" className="text-sm font-medium">{t('settings.tab.settings.failureContact.label')}</label>
        <Input
          id="flow-failure-contact"
          type="email"
          placeholder={t('settings.tab.settings.failureContact.placeholder')}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <p className="text-xs text-muted-fg">
          {t('settings.tab.settings.failureContact.hint')}
        </p>
      </Field>

      <Field className="flex items-center justify-between gap-4">
        <span>
          <label htmlFor="auto-diagnose-enabled" className="text-sm font-medium">
            {t('settings.tab.settings.autoDiagnose.label')}
          </label>
          <p className="text-xs text-muted-fg">{t('settings.tab.settings.autoDiagnose.creditCopy')}</p>
        </span>
        <Switch
          id="auto-diagnose-enabled"
          checked={autoDiagnoseEnabled}
          onChange={setAutoDiagnoseEnabled}
          aria-label={t('settings.tab.settings.autoDiagnose.label')}
        />
      </Field>

      <Field>
        <label htmlFor="auto-diagnose-cooldown" className="text-sm font-medium">
          {t('settings.tab.settings.autoDiagnose.cooldownLabel')}
        </label>
        <Select
          id="auto-diagnose-cooldown"
          value={String(autoDiagnoseCooldownHours)}
          onChange={(e) => setAutoDiagnoseCooldownHours(Number(e.target.value))}
          disabled={!autoDiagnoseEnabled}
        >
          {COOLDOWN_HOURS_OPTIONS.map((hours) => (
            <option key={hours} value={hours}>
              {t(`settings.tab.settings.autoDiagnose.cooldown.${hours}h`)}
            </option>
          ))}
        </Select>
        <p className="text-xs text-muted-fg">
          {t('settings.tab.settings.autoDiagnose.repeatFailureNote')}
        </p>
      </Field>

      {!assistAvailable && (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          {t('settings.tab.settings.autoDiagnose.assistUnavailableHint')}
        </p>
      )}

      <div className="flex justify-end gap-2 pt-2">
        <CancelButton type="button" onClick={() => setValue('')}>
          {t('settings.tab.settings.clear')}
        </CancelButton>
        <PrimaryButton type="button" onClick={() => void onSave()} disabled={updateFlow.isPending}>
          {t('settings.tab.settings.save')}
        </PrimaryButton>
      </div>

      {canDelete && (
        <div className="border-t border-destructive/30 pt-4 mt-4 space-y-2">
          <div className="text-sm font-medium text-destructive">
            {t('settings.tab.settings.dangerZone.title')}
          </div>
          <div className="text-sm font-semibold">
            {t('settings.tab.settings.dangerZone.deleteHeader')}
          </div>
          <p className="text-xs text-muted-fg">
            {t('settings.tab.settings.dangerZone.deleteBody')}
          </p>
          <div className="flex justify-end pt-1">
            <DeleteButton type="button" onClick={() => setDeleteOpen(true)}>
              {t('settings.tab.settings.dangerZone.deleteButton')}
            </DeleteButton>
          </div>
        </div>
      )}

      <DeleteFlowDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        flowName={flowName}
        pending={deleteFlow.isPending}
        onConfirm={() => void onDeleteConfirm()}
      />
    </div>
  );
}
