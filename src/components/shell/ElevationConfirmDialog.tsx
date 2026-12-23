import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setImpersonationActiveMirror } from '@/api/client';
import { useImpersonationCurrent } from '@/api/platform/useImpersonationCurrent';
import { registerElevationPromptListener } from '@/auth/impersonation/elevationPrompt';
import { setCachedElevationReason, ELEVATION_REASON_DISPLAY_TTL_MS } from '@/auth/impersonation/elevationCache';
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogBody,
  DialogActions,
  CancelButton,
  PrimaryButton,
  Textarea,
  Field,
  Label,
  Text,
} from '@/components/ui';

/**
 * Everything that a page needs so that its writes work during an impersonation. A page
 * outside of the app shell has to bring it along (web-008-03).
 */
export function ElevationConfirmDialog() {
  const { t } = useTranslation('platform');
  const { data: current } = useImpersonationCurrent();
  useEffect(() => { setImpersonationActiveMirror(!!current); }, [current]);
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<string>('');
  const [reason, setReason] = useState('');
  const resolverRef = useRef<((r: string | null) => void) | null>(null);

  useEffect(() => registerElevationPromptListener((req) => {
    if (!req) {
      setOpen(false);
      resolverRef.current = null;
      return;
    }
    setAction(req.actionDescription);
    setReason('');
    setOpen(true);
    resolverRef.current = req.resolve;
  }), []);

  const reasonValid = reason.length >= 10 && reason.length <= 500;

  function cancel() {
    resolverRef.current?.(null);
    setOpen(false);
  }
  function submit() {
    if (!reasonValid) return;
    // Display-only echo for ImpersonationBanner — see the WEB-SEC-004 comment
    // on elevationCache.ts. This does NOT make the reason reusable for a
    // future write; api/client.ts always prompts fresh.
    setCachedElevationReason(reason, ELEVATION_REASON_DISPLAY_TTL_MS);
    resolverRef.current?.(reason);
    setOpen(false);
  }

  return (
    <Dialog open={open} onClose={cancel}>
      <DialogTitle>{t('impersonation.elevation.title')}</DialogTitle>
      {current && (
        <DialogDescription>
          {t('impersonation.elevation.context', { name: current.targetUser.name, org: current.targetOrg.name })}
        </DialogDescription>
      )}
      <DialogBody>
        <div className="mb-3">
          <Text className="text-xs uppercase font-medium text-zinc-500">{t('impersonation.elevation.actionLabel')}</Text>
          <Text className="font-mono text-sm">{action}</Text>
        </div>
        {current && (
          <Text className="mb-3 text-xs text-zinc-600 dark:text-zinc-400">
            {t('impersonation.elevation.explainer', { name: current.targetUser.name })}
          </Text>
        )}
        <Field>
          <Label>{t('impersonation.elevation.reasonLabel')}</Label>
          <Textarea
            placeholder={t('impersonation.elevation.reasonPlaceholder')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            maxLength={500}
            autoFocus
            invalid={reason.length > 0 && !reasonValid}
          />
        </Field>
        <Text className="mt-1 text-xs text-zinc-500">{reason.length}/500</Text>
      </DialogBody>
      <DialogActions>
        <CancelButton type="button" onClick={cancel}>
          {t('impersonation.elevation.cancel')}
        </CancelButton>
        <PrimaryButton type="button" disabled={!reasonValid} onClick={submit}>
          {t('impersonation.elevation.submit')}
        </PrimaryButton>
      </DialogActions>
    </Dialog>
  );
}
