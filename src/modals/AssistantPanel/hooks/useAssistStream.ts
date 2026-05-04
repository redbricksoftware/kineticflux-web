// stub — replaced by T29
// T29 will provide the real SSE-driven implementation that POSTs to
// /organizations/:orgId/flows/:flowId/assist/messages and pipes RunEvent-style
// AssistStreamEvents into the assistantStore.
import { useCallback } from 'react';
import type { AssistFormSubmissionValues } from '../../../api/assist/types';

export function useAssistStream(_orgId: string, _flowId: string) {
  const sendUserText = useCallback((_text: string) => Promise.resolve(), []);
  const submitForm = useCallback(
    (_callId: string, _values: AssistFormSubmissionValues) => Promise.resolve(),
    [],
  );
  return { sendUserText, submitForm };
}
