import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormDialog, CancelButton, PrimaryButton, Textarea, Field, ErrorMessage } from '@/components/ui';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/components/data-mapper/schema-config.dto';
import { inferSchemaFromSample, recordSchemaOf } from './inferSchemaFromSample';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAccept: (config: SchemaConfigDTO) => void;
}

export function PasteSampleDialog({ open, onOpenChange, onAccept }: Props) {
  const { t } = useTranslation('canvas');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleAccept = () => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      // web-22-F3: route the error through i18n — no naked English literals.
      setError(t('dataMapper.pasteSample.invalidJson'));
      return;
    }
    const inferred = recordSchemaOf(inferSchemaFromSample(parsed));
    onAccept({ kind: 'sample', data: parsed, inferred });
    onOpenChange(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) {
      setText('');
      setError(null);
    }
    onOpenChange(next);
  };

  return (
    <FormDialog
      open={open}
      onClose={() => handleOpenChange(false)}
      title={t('dataMapper.pasteSample.title')}
      description={t('dataMapper.pasteSample.description')}
      size="2xl"
      footer={
        <>
          <CancelButton onClick={() => handleOpenChange(false)}>{t('dataMapper.pasteSample.cancel')}</CancelButton>
          <PrimaryButton
            type="button"
            onClick={handleAccept}
            disabled={!text.trim()}
            data-testid="paste-sample-accept"
          >
            {t('dataMapper.pasteSample.useAsSource')}
          </PrimaryButton>
        </>
      }
    >
      <Field>
        <Textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError(null);
          }}
          className="h-72 font-mono text-xs"
          placeholder='{ "firstName": "John", "lastName": "Doe" }'
          data-testid="paste-sample-textarea"
          invalid={!!error}
          resizable={false}
        />
        {error && <ErrorMessage>{error}</ErrorMessage>}
      </Field>
    </FormDialog>
  );
}
