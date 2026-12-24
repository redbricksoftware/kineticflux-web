import { QueryClientProvider } from '@tanstack/react-query';
import { packagePagesQueryClient } from '@/api/queryClient';
import { AdminConsole } from '@redbricksoftware/token-svc-ui';
import { RequireAuthReady } from '@/auth/guards/RequireAuthReady';

export function TokenSvcAdminPage() {
  return (
    <div className="h-full p-4">
      <RequireAuthReady>
        <QueryClientProvider client={packagePagesQueryClient}>
          <AdminConsole basePath="/admin/token-svc" />
        </QueryClientProvider>
      </RequireAuthReady>
    </div>
  );
}
