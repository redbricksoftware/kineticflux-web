export function ToolCallBlock({ toolName, args }: { toolName: string; args: unknown }) {
  return (
    <details className="text-xs text-gray-500 border-l-2 pl-2 my-1">
      <summary>🔧 {toolName}</summary>
      <pre className="text-[10px]">{JSON.stringify(args, null, 2)}</pre>
    </details>
  );
}
