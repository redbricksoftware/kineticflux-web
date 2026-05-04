// stub — replaced by T28 (web composer + thread + 5 block renderers).
// DELETE this file when T28 lands the real Composer implementation.

interface Props {
  orgId: string;
  flowId: string;
}

export function Composer(_props: Props) {
  return (
    <div className="border-t p-3 text-xs text-gray-400">Composer (T28)</div>
  );
}
