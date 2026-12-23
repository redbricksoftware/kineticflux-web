import { createContext, useContext } from 'react';

export interface PublishFailedCtxValue {
  isFailed: (nodeId: string) => boolean;
  /** Published, but no run can ever execute the step (STEP_NEVER_RUNS). */
  neverRuns: (nodeId: string) => boolean;
  /** Dismisses either mark. */
  clear: (nodeId: string) => void;
}

export const NO_PUBLISH_FAILURES: PublishFailedCtxValue = {
  isFailed: () => false,
  neverRuns: () => false,
  clear: () => {},
};

export const PublishFailedContext = createContext<PublishFailedCtxValue>(NO_PUBLISH_FAILURES);

export function usePublishFailedContext(): PublishFailedCtxValue {
  return useContext(PublishFailedContext);
}
