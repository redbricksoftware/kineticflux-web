interface ZodIssue {
  path: string[];
  message: string;
  code: string;
}

interface Props {
  nodeId: string;
  fieldName: string | null;
  zodIssues: ZodIssue[];
  onJumpToNode: (nodeId: string) => void;
}

export function ZodValidationBanner({ nodeId, fieldName, zodIssues, onJumpToNode }: Props) {
  return (
    <div role="alert" className="rounded border border-red-400 bg-red-50 p-3 text-sm">
      <p>
        Validation failed on node <code>{nodeId}</code>
        {fieldName ? ` (${fieldName})` : ''}:
      </p>
      <ul className="mt-1 list-disc pl-5">
        {zodIssues.map((iss, i) => (
          <li key={i}>
            {iss.path.join('.')}: {iss.message}
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="mt-2 text-xs underline"
        onClick={() => onJumpToNode(nodeId)}
      >
        Jump to node
      </button>
    </div>
  );
}
