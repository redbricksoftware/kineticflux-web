export function ToolResultBlock({ result }: { result: unknown }) {
  return (
    <details className="text-xs text-gray-500 border-l-2 pl-2 my-1">
      <summary>✓ result</summary>
      <pre className="text-[10px]">{JSON.stringify(result, null, 2)}</pre>
    </details>
  );
}
