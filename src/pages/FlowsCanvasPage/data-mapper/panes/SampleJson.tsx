interface Props {
  data: unknown;
  side: 'source' | 'target';
}

export function SampleJson({ data, side }: Props) {
  // Phase 1b: simple pretty-printed JSON. Pips next to leaf keys land in 1c.
  void side;
  return (
    <pre className="text-[11px] font-mono p-3 whitespace-pre overflow-auto bg-muted text-fg">
      {JSON.stringify(data, null, 2)}
    </pre>
  );
}
