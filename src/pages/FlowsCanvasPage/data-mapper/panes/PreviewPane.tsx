interface Props {
  inputRecord: unknown;
  outputRecord: unknown;
  recordIndex?: number;
}

export function PreviewPane({ inputRecord, outputRecord, recordIndex }: Props) {
  return (
    <div className="grid grid-cols-2 gap-3 p-3 bg-white border-t border-zinc-200 h-32 overflow-auto">
      <div>
        <div className="text-[9px] text-zinc-500 uppercase tracking-wide mb-1">
          Input{recordIndex !== undefined ? ` · record ${recordIndex}` : ''}
        </div>
        <pre className="text-[10px] font-mono bg-zinc-900 text-zinc-100 p-2 rounded overflow-auto">
          {JSON.stringify(inputRecord, null, 2)}
        </pre>
      </div>
      <div>
        <div className="text-[9px] text-zinc-500 uppercase tracking-wide mb-1">Output preview</div>
        <pre className="text-[10px] font-mono bg-zinc-900 text-zinc-100 p-2 rounded overflow-auto">
          {JSON.stringify(outputRecord, null, 2)}
        </pre>
      </div>
    </div>
  );
}
