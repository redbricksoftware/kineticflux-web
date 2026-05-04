import { useState } from 'react';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';
import { DataMapperModal } from '../../data-mapper/DataMapperModal';
import { DataMapperNodeBody } from '../../data-mapper/nodes/DataMapperNodeBody';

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
      <DataMapperNodeBody config={config} onOpen={() => setOpen(true)} />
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
