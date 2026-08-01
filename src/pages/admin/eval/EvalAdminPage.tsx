import { EvalAdminConsole } from '@kineticflux/eval-svc-ui';
import { RequireAuthReady } from '@/auth/guards/RequireAuthReady';

export function EvalAdminPage() {
  return (
    <div className="h-full">
      <RequireAuthReady>
        <EvalAdminConsole />
      </RequireAuthReady>
    </div>
  );
}
