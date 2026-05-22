import { ReactNode, useMemo } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { TokenSvcProvider } from '@kineticflux/token-svc-ui';
import { EvalSvcProvider } from '@kineticflux/eval-svc-ui';
import { queryClient } from '@/api/queryClient';
import { buildTokenSvcConfig } from '@/api/tokenSvc';
import { buildEvalSvcConfig } from '@/api/evalSvc';
import { TooltipProvider } from '@/components/ui/tooltip';

export function Providers({ children }: { children: ReactNode }) {
  // Memoize so the providers don't churn axios + react-query subscriptions on every host re-render.
  const tokenSvcConfig = useMemo(
    () =>
      buildTokenSvcConfig({
        onError: (err) => {
          // Host's existing toast system is not yet wired to a global hook;
          // routing 5xx errors through console.error keeps parity with the
          // pre-token-svc behavior. Replace with a real toast call when the
          // host's toast hook lands (tracked under web/ Toaster work).
          // eslint-disable-next-line no-console
          console.error('[token-svc]', err);
        },
      }),
    [],
  );

  const evalSvcConfig = useMemo(
    () =>
      buildEvalSvcConfig({
        onError: (err) => {
          // eslint-disable-next-line no-console
          console.error('[eval-svc]', err);
        },
      }),
    [],
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TokenSvcProvider config={tokenSvcConfig}>
        <EvalSvcProvider config={evalSvcConfig}>
          <TooltipProvider delayDuration={150}>{children}</TooltipProvider>
        </EvalSvcProvider>
      </TokenSvcProvider>
    </QueryClientProvider>
  );
}
