import { createContext, useContext } from 'react';

export interface PublishFailedCtxValue {
  isFailed: (nodeId: string) => boolean;
  clear: (nodeId: string) => void;
}

export const PublishFailedContext = createContext<PublishFailedCtxValue>({
  isFailed: () => false,
  clear: () => {},
});

export function usePublishFailedContext(): PublishFailedCtxValue {
  return useContext(PublishFailedContext);
}
