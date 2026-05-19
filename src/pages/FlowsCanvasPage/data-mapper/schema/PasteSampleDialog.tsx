import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import type { SchemaConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/schema-config.dto';
import { inferSchemaFromSample } from './inferSchemaFromSample';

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
    } catch (e) {
      setError(`Invalid JSON: ${(e as Error).message}`);
      return;
    }
    const inferred = inferSchemaFromSample(parsed);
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
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/40 z-40" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-card-bg rounded-md w-[640px] max-w-[90vw] p-4 shadow-xl z-50">
          <Dialog.Title className="text-sm font-semibold mb-2">{t('dataMapper.pasteSample.title')}</Dialog.Title>
          <Dialog.Description className="text-xs text-muted-fg mb-3">
            {t('dataMapper.pasteSample.description')}
          </Dialog.Description>
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (error) setError(null);
            }}
            className="w-full h-72 font-mono text-xs border border-input bg-card-bg text-fg placeholder:text-muted-fg rounded p-2 outline-none focus:ring-2 focus:ring-indigo-200"
            placeholder='{ "firstName": "John", "lastName": "Doe" }'
            data-testid="paste-sample-textarea"
          />
          {error && <div className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</div>}
          <div className="mt-3 flex justify-end gap-2">
            <Dialog.Close className="px-3 py-1.5 text-xs rounded border border-input text-fg">{t('dataMapper.pasteSample.cancel')}</Dialog.Close>
            <button
              type="button"
              onClick={handleAccept}
              disabled={!text.trim()}
              className="px-3 py-1.5 text-xs rounded bg-indigo-600 text-white disabled:opacity-50"
              data-testid="paste-sample-accept"
            >
              {t('dataMapper.pasteSample.useAsSource')}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
