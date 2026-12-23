import { useState } from 'react';
import type { JsonSchemaInputDTO } from '@kineticflux/shared-dto/components/llm-extract/json-schema-input.dto';
import { useTranslation } from 'react-i18next';
import { useIsCanvasReadOnly } from '@/canvas/CanvasModeContext';

interface JsonSchemaInputProps {
  input: JsonSchemaInputDTO;
  value: object;
  onChange: (next: object) => void;
}

type Mode = 'visual' | 'raw';

interface FieldRow {
  /** Stable client-side id so React keys are not index-based on a reorderable list. */
  _id: string;
  name: string;
  /** The name in the schema while `name` is that of another field. */
  storedName?: string;
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  required: boolean;
  description: string;
  itemsType?: 'string' | 'number' | 'integer' | 'boolean';
  properties?: FieldRow[];
}

export function JsonSchemaInput({ input, value, onChange }: JsonSchemaInputProps) {
  const { t } = useTranslation('canvas');
  // Its text is kept here, so nothing would take back what is typed where no change is taken.
  const readOnly = useIsCanvasReadOnly();
  const [mode, setMode] = useState<Mode>(() =>
    representableAsVisual(value) ? 'visual' : 'raw',
  );

  // PATTERN-RENDERSYNC: sentinel starts `undefined` so the first render (even
  // on a cache-hit mount where `value` is already populated) always syncs. If
  // it started as JSON.stringify(value) the very first render would skip the
  // sync and rawText would diverge whenever `value` changes from the outside.
  const [rawTextSentinel, setRawTextSentinel] = useState<string | undefined>(undefined);
  const [rawText, setRawText] = useState(() => JSON.stringify(value ?? {}, null, 2));
  const [rawError, setRawError] = useState<string | null>(null);

  // Sync rawText when the external `value` prop changes (e.g. reset, external
  // store update). We do this at render time rather than in a useEffect to
  // avoid the stale-closure / double-render that setEffect causes. The sentinel
  // ensures we don't overwrite typing in progress: we only re-sync when value
  // referentially changes.
  //
  // WEB-BUG-010: `valueKey` uses the COMPACT serialization and the sentinel is
  // only ever advanced (in onChange below) to the matching COMPACT
  // `JSON.stringify(parsed)`. Both sides of this comparison must use the same
  // serialization, otherwise a valid-but-pretty or transient-invalid keystroke
  // looks like an external change and this branch reverts the textarea,
  // wiping in-progress typing.
  const valueKey = JSON.stringify(value ?? {});
  if (rawTextSentinel !== valueKey) {
    setRawTextSentinel(valueKey);
    setRawText(JSON.stringify(value ?? {}, null, 2));
    setRawError(null);
  }

  const visualLocked = !representableAsVisual(value);
  const shownMode = visualLocked ? 'raw' : mode;

  // The rows are kept here, since a field without a name is not in the schema yet.
  // They follow `value` when that is not what they themselves have committed.
  // `sent`: committed and not back yet, for on the canvas card that takes a render or more.
  const [visual, setVisual] = useState(() => ({ key: valueKey, sent: [] as string[], rows: schemaToRows(value) }));
  if (visual.key !== valueKey) {
    const own = visual.sent.indexOf(valueKey);
    setVisual({ key: valueKey, ...(own >= 0 ? { sent: visual.sent.slice(own + 1), rows: visual.rows } : { sent: [], rows: schemaToRows(value) }) });
  }

  return (
    <div className="space-y-2" data-testid={`input-${input.name}`}>
      {/* Tab toggle */}
      <div className="flex gap-1" role="tablist">
        <button
          role="tab"
          aria-selected={shownMode === 'visual'}
          disabled={visualLocked}
          onClick={() => setMode('visual')}
          className={
            'rounded px-2 py-0.5 text-[11px] font-medium transition-colors ' +
            (shownMode === 'visual'
              ? 'bg-fg text-bg'
              : 'bg-muted text-muted-fg hover:bg-muted/70 disabled:opacity-40 disabled:cursor-not-allowed')
          }
        >
          {t('llmExtract.schema.tabVisual')}
        </button>
        <button
          role="tab"
          aria-selected={shownMode === 'raw'}
          onClick={() => setMode('raw')}
          className={
            'rounded px-2 py-0.5 text-[11px] font-medium transition-colors ' +
            (shownMode === 'raw'
              ? 'bg-fg text-bg'
              : 'bg-muted text-muted-fg hover:bg-muted/70')
          }
        >
          {t('llmExtract.schema.tabRaw')}
        </button>
      </div>

      {visualLocked && (
        <div
          className="rounded bg-amber-50 p-2 text-[11px] text-amber-700 dark:bg-amber-950 dark:text-amber-200"
          role="status"
        >
          {t('llmExtract.schema.visualLocked')}
        </div>
      )}

      {shownMode === 'visual' ? (
        <VisualBuilder
          rows={visual.rows}
          readOnly={readOnly}
          onChange={(edited) => {
            const rows = withStoredNames(edited);
            const schema = rowsToSchema(rows);
            const key = JSON.stringify(schema);
            const { sent } = visual;
            // One that changes nothing never comes back.
            setVisual({ ...visual, sent: key === (sent.at(-1) ?? visual.key) ? sent : [...sent, key], rows });
            onChange(schema);
          }}
        />
      ) : (
        <textarea
          className="w-full rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-2 py-1 text-[11px] font-mono"
          ref={(field) => field?.setCustomValidity(rawError ?? '')}
          aria-invalid={rawError ? true : undefined}
          value={rawText}
          readOnly={readOnly}
          onChange={(e) => {
            // Update local display state immediately so the user sees their typing.
            setRawText(e.target.value);
            try {
              const parsed = JSON.parse(e.target.value);
              // A valid JSON Schema root must be a non-array object. Arrays pass
              // `typeof` === 'object' but are not valid schemas, so reject them.
              if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
                setRawError(null);
                // Advance the resync sentinel to the CANONICAL (compact)
                // serialization — the exact form `valueKey` uses at render time.
                // Because the parent commits `parsed` back as `value`, the next
                // render sees sentinel === valueKey and does NOT revert the
                // textarea. (WEB-BUG-010: the old code stored the raw typed
                // string here, so a pretty/multiline valid edit had sentinel !=
                // valueKey and got clobbered.)
                setRawTextSentinel(JSON.stringify(parsed));
                // Only commit valid values upstream — while the textarea shows
                // broken/intermediate text we intentionally do NOT call onChange
                // so the parent never receives an invalid schema. The local
                // rawText state tracks the editing session; the committed value
                // in the parent is always the last successfully parsed schema.
                onChange(parsed);
              } else {
                setRawError(t('llmExtract.schema.rawInvalid'));
                // Leave the sentinel UNTOUCHED. A transient-invalid keystroke is
                // not an external value change, so it must not trip the
                // render-phase resync (which would wipe the in-progress edit).
                // Do not call onChange — keep the last valid committed value.
              }
            } catch (err) {
              setRawError(
                t('llmExtract.schema.rawParseError', {
                  msg: err instanceof Error ? err.message : String(err),
                }),
              );
              // Leave the sentinel UNTOUCHED (see above) — an unparseable
              // intermediate keystroke must not trigger the resync/revert.
              // Do not call onChange — keep the last valid committed value.
            }
          }}
          rows={12}
          spellCheck={false}
        />
      )}

      {rawError && shownMode === 'raw' && (
        <div className="mt-1 text-[11px] text-red-600 dark:text-red-400" role="alert">
          {rawError}
        </div>
      )}
    </div>
  );
}

/** Whether the rows can hold all of the schema: what they cannot would be gone with the first edit. */
function representableAsVisual(schema: unknown): boolean {
  if (schema == null || typeof schema !== 'object' || Object.keys(schema).length === 0) return true;
  return comparable(rowsToSchema(schemaToRows(schema))) === comparable(schema);
}

/** The schema as text, without the differences that mean nothing. */
function comparable(schema: unknown): string {
  return JSON.stringify(schema, (key, value: unknown) => {
    if (value === null || typeof value !== 'object') return key === 'description' && value === '' ? undefined : value;
    if (Array.isArray(value)) return key === 'required' ? [...(value as string[])].sort() : value;
    const { required, ...rest } = value as Record<string, unknown>;
    const full = {
      ...rest,
      ...(rest.type === 'object' && rest.properties === undefined ? { properties: {} } : {}),
      ...(Array.isArray(required) && required.length === 0 ? {} : { required }),
    };
    return Object.fromEntries(Object.entries(full).sort(([a], [b]) => (a < b ? -1 : 1)));
  });
}

let _rowIdCounter = 0;
function nextRowId() {
  return `fr-${(_rowIdCounter++).toString()}`;
}

function schemaToRows(schema: unknown): FieldRow[] {
  if (!schema || typeof schema !== 'object') return [];
  const s = schema as Record<string, unknown>;
  if (s.type !== 'object' || !s.properties) return [];
  const required = new Set((s.required as string[] | undefined) ?? []);
  return Object.entries(s.properties as Record<string, Record<string, unknown>>).map(
    ([name, prop]) => ({
      _id: nextRowId(),
      name,
      storedName: name,
      type: (prop.type as FieldRow['type']) ?? 'string',
      required: required.has(name),
      description: (prop.description as string | undefined) ?? '',
      itemsType:
        prop.type === 'array'
          ? ((prop.items as Record<string, unknown>)?.type as FieldRow['itemsType'])
          : undefined,
      properties: prop.type === 'object' ? schemaToRows(prop) : undefined,
    }),
  );
}

const isDuplicate = (rows: FieldRow[], row: FieldRow) => row.name !== '' && rows.some((r) => r !== row && r.name === row.name);

/** Of two fields with one name it is the one that was given it last. */
const isRefused = (rows: FieldRow[], row: FieldRow) => isDuplicate(rows, row) && row.storedName !== row.name;

/** A name that another field has would take its place in the schema, so the field keeps the one it had. */
function withStoredNames(rows: FieldRow[]): FieldRow[] {
  return rows.map((row) => (isDuplicate(rows, row) ? row : { ...row, storedName: row.name }));
}

function rowsToSchema(rows: FieldRow[]): object {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const row of rows) {
    const name = row.storedName ?? row.name;
    if (!name || Object.hasOwn(properties, name)) continue;
    const node: Record<string, unknown> = { type: row.type };
    if (row.description) node.description = row.description;
    if (row.type === 'array' && row.itemsType) {
      node.items = { type: row.itemsType };
    }
    if (row.type === 'object' && row.properties) {
      const nested = rowsToSchema(row.properties) as {
        properties: object;
        required?: string[];
      };
      node.properties = nested.properties;
      if (Array.isArray((nested as { required?: string[] }).required)) {
        node.required = (nested as { required?: string[] }).required;
      }
    }
    properties[name] = node;
    if (row.required) required.push(name);
  }
  const out: Record<string, unknown> = { type: 'object', properties };
  if (required.length > 0) out.required = required;
  return out;
}

function VisualBuilder({
  rows,
  readOnly,
  onChange,
}: {
  rows: FieldRow[];
  readOnly: boolean;
  onChange: (next: FieldRow[]) => void;
}) {
  const { t } = useTranslation('canvas');

  const update = (idx: number, patch: Partial<FieldRow>) => {
    const next = rows.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    onChange(next);
  };
  const remove = (idx: number) => onChange(rows.filter((_, i) => i !== idx));
  const add = () =>
    onChange([...rows, { _id: nextRowId(), name: '', storedName: '', type: 'string', required: false, description: '' }]);

  return (
    <fieldset disabled={readOnly} className="min-w-0 space-y-2">
      {rows.map((row, idx) => (
        <div key={row._id} className="flex flex-wrap items-center gap-1">
          <input
            type="text"
            placeholder={t('llmExtract.schema.fieldName') as string}
            value={row.name}
            aria-invalid={isRefused(rows, row)}
            onChange={(e) => update(idx, { name: e.target.value })}
            className="w-24 rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-1.5 py-0.5 text-[11px]"
          />
          <select
            value={row.type}
            onChange={(e) => update(idx, { type: e.target.value as FieldRow['type'] })}
            className="rounded border border-input bg-card-bg text-fg px-1.5 py-0.5 text-[11px]"
          >
            <option value="string">{t('llmExtract.schema.type.string')}</option>
            <option value="number">{t('llmExtract.schema.type.number')}</option>
            <option value="integer">{t('llmExtract.schema.type.integer')}</option>
            <option value="boolean">{t('llmExtract.schema.type.boolean')}</option>
            <option value="array">{t('llmExtract.schema.type.array')}</option>
            <option value="object">{t('llmExtract.schema.type.object')}</option>
          </select>
          {row.type === 'array' && (
            <select
              value={row.itemsType ?? 'string'}
              onChange={(e) =>
                update(idx, { itemsType: e.target.value as FieldRow['itemsType'] })
              }
              className="rounded border border-input bg-card-bg text-fg px-1.5 py-0.5 text-[11px]"
            >
              <option value="string">{t('llmExtract.schema.type.string')}</option>
              <option value="number">{t('llmExtract.schema.type.number')}</option>
              <option value="integer">{t('llmExtract.schema.type.integer')}</option>
              <option value="boolean">{t('llmExtract.schema.type.boolean')}</option>
            </select>
          )}
          <label className="flex items-center gap-1 text-[11px] text-muted-fg">
            <input
              type="checkbox"
              checked={row.required}
              onChange={(e) => update(idx, { required: e.target.checked })}
              className="accent-primary"
            />
            {t('llmExtract.schema.required')}
          </label>
          <input
            type="text"
            placeholder={t('llmExtract.schema.fieldDescription') as string}
            value={row.description}
            onChange={(e) => update(idx, { description: e.target.value })}
            className="min-w-0 flex-1 rounded border border-input bg-card-bg text-fg placeholder:text-muted-fg px-1.5 py-0.5 text-[11px]"
          />
          <button
            type="button"
            onClick={() => remove(idx)}
            aria-label={t('llmExtract.schema.removeField') as string}
            className="rounded p-1 text-muted-fg hover:bg-muted hover:text-red-600 dark:hover:text-red-400"
          >
            ×
          </button>
          {isRefused(rows, row) && (
            <p role="alert" className="w-full text-[11px] text-red-600 dark:text-red-400">{t('llmExtract.schema.duplicateName')}</p>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={add}
        className="rounded border border-input bg-card-bg text-muted-fg px-2 py-0.5 text-[11px] hover:bg-muted hover:text-fg"
      >
        {t('llmExtract.schema.addField')}
      </button>
    </fieldset>
  );
}
