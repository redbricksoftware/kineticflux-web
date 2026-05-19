import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-config.dto';
import { parseOpenApi, type ParsedOpenApi } from './parseOpenApi';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAccept: (config: SchemaConfigDTO) => void;
}

export function SwaggerImportDialog({ open, onOpenChange, onAccept }: Props) {
  const { t } = useTranslation('canvas');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedOpenApi | null>(null);
  const [endpointKey, setEndpointKey] = useState<string>('');
  const [status, setStatus] = useState<string>('');

  const tryParse = () => {
    setError(null);
    try { setParsed(parseOpenApi(text)); }
    catch (e) { setError((e as Error).message); }
  };

  const endpoints = useMemo(() => parsed?.endpoints ?? [], [parsed]);
  const selected = useMemo(
    () => endpoints.find(e => `${e.path}|${e.method}` === endpointKey) ?? null,
    [endpoints, endpointKey],
  );

  const accept = () => {
    if (!parsed || !selected) return;
    const inferred = parsed.schemas.get(`${selected.path}|${selected.method}|${status}`);
    if (!inferred) { setError(t('dataMapper.swagger.noSchema')); return; }
    onAccept({
      kind: 'swagger', spec: text,
      path: selected.path, method: selected.method, status, inferred,
    });
    onOpenChange(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/40 z-40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-card-bg rounded-md w-[720px] max-w-[90vw] p-4 shadow-xl z-50">
          <Dialog.Title className="text-sm font-semibold mb-2">{t('dataMapper.swagger.title')}</Dialog.Title>
          <Dialog.Description className="text-xs text-muted-fg mb-3">
            {t('dataMapper.swagger.description')}
          </Dialog.Description>
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            className="w-full h-48 font-mono text-xs border border-input bg-card-bg text-fg placeholder:text-muted-fg rounded p-2"
            placeholder={t('dataMapper.swagger.placeholder')}
            data-testid="swagger-spec"
          />
          <div className="flex gap-2 mt-2">
            <button onClick={tryParse} className="text-xs px-3 py-1 border border-input rounded text-fg">{t('dataMapper.swagger.parse')}</button>
            {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
          </div>
          {parsed && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <div className="text-[10px] text-muted-fg uppercase mb-1">{t('dataMapper.swagger.endpoint')}</div>
                <select
                  className="w-full border border-input bg-card-bg text-fg rounded px-2 py-1 text-xs"
                  value={endpointKey}
                  onChange={e => { setEndpointKey(e.target.value); setStatus(''); }}
                  data-testid="endpoint-select"
                >
                  <option value="">{t('dataMapper.swagger.endpointPick')}</option>
                  {endpoints.map(e => (
                    <option key={`${e.path}|${e.method}`} value={`${e.path}|${e.method}`}>
                      {e.method} {e.path}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="text-[10px] text-muted-fg uppercase mb-1">{t('dataMapper.swagger.status')}</div>
                <select
                  className="w-full border border-input bg-card-bg text-fg rounded px-2 py-1 text-xs"
                  value={status}
                  onChange={e => setStatus(e.target.value)}
                  disabled={!selected}
                  data-testid="status-select"
                >
                  <option value="">{t('dataMapper.swagger.statusPick')}</option>
                  {selected?.statuses.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Dialog.Close className="px-3 py-1.5 text-xs rounded border border-input text-fg">{t('dataMapper.swagger.cancel')}</Dialog.Close>
            <button
              type="button"
              onClick={accept}
              disabled={!selected || !status}
              className="px-3 py-1.5 text-xs rounded bg-indigo-600 text-white disabled:opacity-50"
              data-testid="swagger-accept"
            >
              {t('dataMapper.swagger.useAsSource')}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
