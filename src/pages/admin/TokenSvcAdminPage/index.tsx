import { AdminConsole } from '@kineticflux/token-svc-ui';

export function TokenSvcAdminPage() {
  return (
    <div className="h-full p-4">
      <AdminConsole basePath="/admin/token-svc" />
    </div>
  );
}
