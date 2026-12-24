import { QueryClientProvider } from '@tanstack/react-query';
import { packagePagesQueryClient } from '@/api/queryClient';
import { EvalAdminConsole } from '@redbricksoftware/eval-svc-ui';
import { RequireAuthReady } from '@/auth/guards/RequireAuthReady';

export function EvalAdminPage() {
  return (
    <div className="h-full">
      <RequireAuthReady>
        <QueryClientProvider client={packagePagesQueryClient}>
          <EvalAdminConsole />
        </QueryClientProvider>
      </RequireAuthReady>
    </div>
  );
}
