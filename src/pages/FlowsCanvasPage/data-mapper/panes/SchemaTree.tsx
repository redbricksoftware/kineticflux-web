import type { SchemaTreeDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-tree.dto';

interface Props {
  schema: SchemaTreeDTO;
  side: 'source' | 'target';
  /** Optional sample values keyed by field name. */
  values?: Record<string, unknown>;
}

interface FlatField {
  path: string;
  name: string;
  type: string;
  optional: boolean;
  value?: unknown;
}

function flatten(node: SchemaTreeDTO, basePath: string, values: Record<string, unknown> | undefined): FlatField[] {
  // Phase 1: only flat objects. Nested handling lands in Phase 2.
  if (node.kind !== 'object') return [];
  return Object.entries(node.fields).map(([k, child]) => {
    const path = basePath ? `${basePath}.${k}` : `$.${k}`;
    const type = child.kind === 'scalar' ? child.scalarType : child.kind;
    return {
      path,
      name: k,
      type,
      optional: child.optional,
      value: values ? values[k] : undefined,
    };
  });
}

export function SchemaTree({ schema, side, values }: Props) {
  const fields = flatten(schema, '', values);

  return (
    <div className="flex flex-col text-xs" data-testid={`schema-tree-${side}`}>
      {fields.map((f) => (
        <div key={f.path} className="flex items-center gap-2 px-2 py-1 hover:bg-zinc-50">
          {side === 'target' && <Pip side="left" path={f.path} />}
          <span className="text-zinc-900">{f.name}</span>
          <span className="text-zinc-400 italic text-[10px]">
            {f.type}
            {f.optional ? '?' : ''}
          </span>
          {f.value !== undefined && (
            <span className="ml-auto font-mono text-[10px] text-indigo-600 truncate max-w-[40%]">
              {JSON.stringify(f.value)}
            </span>
          )}
          {side === 'source' && <Pip side="right" path={f.path} />}
        </div>
      ))}
    </div>
  );
}

function Pip({ side, path }: { side: 'left' | 'right'; path: string }) {
  return (
    <div
      data-mapper-pip="true"
      data-field-path={path}
      data-side={side}
      className={[
        'w-2.5 h-2.5 rounded-full bg-blue-500 border-2 border-white shadow-[0_0_0_1px_#3b82f6]',
        side === 'right' ? 'ml-auto' : '',
      ].join(' ')}
    />
  );
}
