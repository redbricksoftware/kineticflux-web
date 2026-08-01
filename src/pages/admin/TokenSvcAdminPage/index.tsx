import { AdminConsole } from '@kineticflux/token-svc-ui';
import { RequireAuthReady } from '@/auth/guards/RequireAuthReady';

export function TokenSvcAdminPage() {
  return (
    <div className="h-full p-4">
      <RequireAuthReady>
        <AdminConsole basePath="/admin/token-svc" />
      </RequireAuthReady>
    </div>
  );
}
