interface Props {
  upstreamLabel: string;
  sourceHandle: string;
  onClick?: () => void;
}

export function ConnectedInputBadge({ upstreamLabel, sourceHandle, onClick }: Props) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-mono text-blue-900 hover:bg-blue-200 dark:bg-blue-950 dark:text-blue-200"
      title={`Wired from ${upstreamLabel}.${sourceHandle}`}
    >
      <span aria-hidden>↳</span>
      <span>from {upstreamLabel}.{sourceHandle}</span>
    </button>
  );
}
