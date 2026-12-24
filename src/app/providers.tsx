import type { ReactNode} from 'react';
import { useMemo } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { TokenSvcProvider } from '@redbricksoftware/token-svc-ui';
import { EvalSvcProvider } from '@redbricksoftware/eval-svc-ui/provider';
import { queryClient } from '@/api/queryClient';
import { useAuthStore } from '@/auth/authStore';
import { buildTokenSvcConfig } from '@/api/tokenSvc';
import { buildEvalSvcConfig } from '@/api/evalSvc';
import { reportError } from '@/lib/reportError';
import { TooltipProvider } from '@/components/ui/tooltip';

export function Providers({ children }: { children: ReactNode }) {
  // Memoize so the providers don't churn axios + react-query subscriptions on every host re-render.
  const tokenSvcConfig = useMemo(
    () =>
      buildTokenSvcConfig({
        // Route token-svc errors through the shared error console + toast
        // pipeline (same sink the rest of the app uses) instead of a bare
        // console.error placeholder.
        onError: (error) => {
          reportError({ id: 'token-svc.error', boundary: 'http', error });
        },
      }),
    [],
  );

  const evalSvcConfig = useMemo(
    () =>
      buildEvalSvcConfig({
        onError: (error) => {
          reportError({ id: 'eval-svc.error', boundary: 'http', error });
        },
      }),
    [],
  );

  const isLeaving = useAuthStore((s) => s.isLeaving);
  if (isLeaving) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <TokenSvcProvider config={tokenSvcConfig}>
        {/* Without it this provider makes its own client, and every page below would use that one: no alert for a refused action. */}
        <EvalSvcProvider config={evalSvcConfig} queryClient={queryClient}>
          <TooltipProvider delayDuration={150}>{children}</TooltipProvider>
        </EvalSvcProvider>
      </TokenSvcProvider>
    </QueryClientProvider>
  );
}
