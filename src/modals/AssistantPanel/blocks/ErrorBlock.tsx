import { AlertTriangle } from 'lucide-react';
import { humanizeAssistError } from '../humanizeAssistError';

export function ErrorBlock({ code, message }: { code: string; message: string }) {
  return (
    <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2">
      <div className="flex items-center gap-1 font-medium">
        <AlertTriangle size={12} aria-hidden="true" />
        {humanizeAssistError(code)}
      </div>
      <div className="text-[10px] text-red-500 mt-0.5">{code}: {message}</div>
    </div>
  );
}
