import type { TFunction } from 'i18next';
import { isAxiosError } from 'axios';
import { RerunVersionModeENUM } from '@kineticflux/shared-dto/enums/flowRun.enum';
import { reportError } from '@/lib/reportError';
import { useAlertStore } from '@/stores/alertStore';
import type { RerunRequestBody } from './RerunMenu';

/** Says why a run was not run again. If its trigger is gone from the flow, the version that it ran with still has it. */
export function tellRerunRefused(id: string, err: unknown, body: RerunRequestBody, t: TFunction, rerun: (body: RerunRequestBody) => void): void {
  const code = isAxiosError<{ code?: string }>(err) ? err.response?.data?.code : undefined;
  if (code !== 'RUN_TRIGGER_GONE') {
    reportError({ id, boundary: 'run', error: err });
    return;
  }
  const action = {
    label: t('runs:rerun.runOriginal'),
    onClick: () => {
      // Only while this message shows, and it goes at once: a second click would start a second run.
      const { alerts, dismiss } = useAlertStore.getState();
      const shown = alerts.find((a) => a.action === action);
      if (!shown) return;
      dismiss(shown.id);
      rerun({ ...body, versionMode: RerunVersionModeENUM.ORIGINAL });
    },
  };
  useAlertStore.getState().push({
    variant: 'error',
    title: t('runs:rerun.triggerGone'),
    description: t('runs:rerun.triggerGoneHint'),
    ttl: null,
    dedupeKey: 'rerun-trigger-gone',
    action,
  });
}
