import type { SecretRefSummary } from '@/api/secret-refs';

/** Whether a flow may use this secret. A connection may use more: it does not ask this. */
export const isForFlows = (ref: Pick<SecretRefSummary, 'bindable'>): boolean => ref.bindable !== false;
