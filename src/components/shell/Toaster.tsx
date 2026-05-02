import { useAlertStore } from '@/stores/alertStore';
import { cn } from '@/lib/utils';

export function Toaster() {
  const { alerts, dismiss } = useAlertStore();
  return (
    <div className="pointer-events-none fixed bottom-4 left-4 z-50 flex flex-col gap-2">
      {alerts.map((a) => (
        <div
          key={a.id}
          className={cn(
            'pointer-events-auto max-w-sm cursor-pointer rounded-md border px-4 py-3 text-sm shadow-lg',
            a.variant === 'success' && 'border-green-200 bg-green-50 text-green-900',
            a.variant === 'error' && 'border-red-200 bg-red-50 text-red-900',
            a.variant === 'info' && 'border-border bg-bg',
          )}
          onClick={() => dismiss(a.id)}
        >
          <div className="font-medium">{a.title}</div>
          {a.description && <div className="mt-1 text-xs opacity-80">{a.description}</div>}
        </div>
      ))}
    </div>
  );
}
