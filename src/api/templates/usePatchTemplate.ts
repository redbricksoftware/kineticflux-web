import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { AxiosError } from 'axios';
import { useTranslation } from 'react-i18next';
import { client } from '@/api/client';
import { messageFor } from '@/lib/httpError';
import { useAlertStore } from '@/stores/alertStore';
import { TEMPLATES_QUERY_KEY } from './useListTemplates';
import type { PatchTemplateDTO, TemplateRowDTO } from './types';

export function usePatchTemplate() {
  const qc = useQueryClient();
  const { t } = useTranslation(['admin', 'errors']);
  const push = useAlertStore((s) => s.push);
  return useMutation<TemplateRowDTO, AxiosError<unknown>, { templateId: string; body: PatchTemplateDTO }>({
    mutationFn: async (vars) => {
      const res = await client.patch<TemplateRowDTO>(
        `/templates/${encodeURIComponent(vars.templateId)}`,
        vars.body,
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: TEMPLATES_QUERY_KEY });
    },
    // Own onError so the global MutationCache.onError skips this hook (no double-toast).
    // The page-level catch retains non-toast cleanup (setEditing, console.error).
    onError: (err) => {
      push({ variant: 'error', title: messageFor(err, t) });
    },
  });
}
