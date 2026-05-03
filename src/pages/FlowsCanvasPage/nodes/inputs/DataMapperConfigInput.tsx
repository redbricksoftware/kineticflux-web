import { useState } from 'react';
import { Shuffle } from 'lucide-react';
import type { DataMapperConfigDTO } from '@integrationbuilder/shared-dto';
import { DataMapperModal } from '../../data-mapper/DataMapperModal';

interface Props {
  value: DataMapperConfigDTO | undefined;
  onChange: (v: DataMapperConfigDTO) => void;
}

const EMPTY_CONFIG: DataMapperConfigDTO = {
  mode: 'manual',
  source: { kind: 'sample', data: null, inferred: { kind: 'object', optional: false, fields: {} } },
  target: { kind: 'manual', inferred: { kind: 'object', optional: false, fields: {} } },
  mappings: [],
  dynamicFields: [],
  outputMode: 'single',
  errorMode: 'fail',
  cacheMode: 'always',
};

export function DataMapperConfigInput({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const config = value ?? EMPTY_CONFIG;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full flex items-center justify-center gap-1.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs"
        data-testid="open-data-mapper"
      >
        <Shuffle size={11} /> Open Mapper
      </button>
      {open && (
        <DataMapperModal
          open={open}
          onOpenChange={setOpen}
          initial={config}
          onSave={onChange}
        />
      )}
    </>
  );
}
