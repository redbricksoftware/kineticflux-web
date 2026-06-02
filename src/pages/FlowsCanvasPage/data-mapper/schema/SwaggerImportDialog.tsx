import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FormDialog, CancelButton, PrimaryButton, SecondaryButton, Textarea, Field, Select } from '@/components/ui';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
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
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      title={t('dataMapper.swagger.title')}
      description={t('dataMapper.swagger.description')}
      size="3xl"
      footer={
        <>
          <CancelButton onClick={() => onOpenChange(false)}>{t('dataMapper.swagger.cancel')}</CancelButton>
          <PrimaryButton
            type="button"
            onClick={accept}
            disabled={!selected || !status}
            data-testid="swagger-accept"
          >
            {t('dataMapper.swagger.useAsSource')}
          </PrimaryButton>
        </>
      }
    >
      <Field>
        <Textarea
          value={text}
          onChange={e => setText(e.target.value)}
          className="h-48 font-mono text-xs"
          placeholder={t('dataMapper.swagger.placeholder')}
          data-testid="swagger-spec"
          resizable={false}
        />
      </Field>
      <div className="flex gap-2 mt-2">
        <SecondaryButton type="button" onClick={tryParse}>{t('dataMapper.swagger.parse')}</SecondaryButton>
        {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
      </div>
      {parsed && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <div className="text-[10px] text-muted-fg uppercase mb-1">{t('dataMapper.swagger.endpoint')}</div>
            <Select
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
            </Select>
          </div>
          <div>
            <div className="text-[10px] text-muted-fg uppercase mb-1">{t('dataMapper.swagger.status')}</div>
            <Select
              value={status}
              onChange={e => setStatus(e.target.value)}
              disabled={!selected}
              data-testid="status-select"
            >
              <option value="">{t('dataMapper.swagger.statusPick')}</option>
              {selected?.statuses.map(s => <option key={s} value={s}>{s}</option>)}
            </Select>
          </div>
        </div>
      )}
    </FormDialog>
  );
}
