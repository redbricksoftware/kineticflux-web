import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FormDialog, CancelButton, PrimaryButton, SecondaryButton, Textarea, Field, Select } from '@/components/ui';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import { recordSchemaOf } from './inferSchemaFromSample';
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
  // web-22-F2: snapshot the text that produced the current parse result so
  // that accept() always stores the exact spec the user parsed, not any edits
  // made afterward without re-clicking Parse.
  const [parsedFromText, setParsedFromText] = useState<string>('');
  const [endpointKey, setEndpointKey] = useState<string>('');
  const [status, setStatus] = useState<string>('');

  const tryParse = () => {
    setError(null);
    // web-22-F2: capture the text version at parse-time; reset selections.
    const currentText = text;
    try {
      const result = parseOpenApi(currentText);
      if (result.endpoints.length === 0) setError(t('dataMapper.swagger.noEndpoints'));
      setParsed(result);
      setParsedFromText(currentText);
      setEndpointKey('');
      setStatus('');
    } catch {
      // web-22-F4: surface a localized error instead of the raw parser message.
      setError(t('dataMapper.swagger.parseError'));
    }
  };

  const endpoints = useMemo(() => parsed?.endpoints ?? [], [parsed]);
  const selected = useMemo(
    () => endpoints.find(e => `${e.path}|${e.method}` === endpointKey) ?? null,
    [endpoints, endpointKey],
  );

  const schema = useMemo(
    () => (parsed && selected && status ? parsed.schemaOf(selected.path, selected.method, status) : null),
    [parsed, selected, status],
  );

  const accept = () => {
    if (!parsed || !selected) return;
    if (!schema) { setError(t('dataMapper.swagger.noSchema')); return; }
    // web-22-F2: use parsedFromText (the snapshot at parse-time) instead of
    // the live textarea value so spec and inferred always correspond.
    onAccept({
      kind: 'swagger', spec: parsedFromText,
      path: selected.path, method: selected.method, status, inferred: recordSchemaOf(schema.tree),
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
      {parsed && endpoints.length > 0 && (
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
      {schema && (schema.unresolved.length > 0 || schema.cut) && (
        <div role="status" className="mt-2 text-xs text-amber-700 dark:text-amber-400">
          {schema.unresolved.length > 0 && <p>{t('dataMapper.swagger.unresolved', { refs: schema.unresolved.slice(0, 5).join(', ') })}</p>}
          {schema.cut && <p>{t('dataMapper.swagger.cut')}</p>}
        </div>
      )}
    </FormDialog>
  );
}
