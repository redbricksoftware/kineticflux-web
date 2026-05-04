export function ErrorBlock({ code, message }: { code: string; message: string }) {
  return (
    <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded p-2">
      ⚠ {code}: {message}
    </div>
  );
}
