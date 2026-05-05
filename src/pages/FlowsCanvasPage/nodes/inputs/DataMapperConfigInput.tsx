import { useState } from 'react';
import type { DataMapperConfigDTO } from '@kineticflux/shared-dto/dist/components/data-mapper/data-mapper-config.dto';
import { DataMapperModal } from '../../data-mapper/DataMapperModal';
import { DataMapperNodeBody } from '../../data-mapper/nodes/DataMapperNodeBody';
import { EMPTY_DATA_MAPPER_CONFIG } from '../../data-mapper/defaults';

interface Props {
  value: DataMapperConfigDTO | undefined;
  onChange: (v: DataMapperConfigDTO) => void;
}

export function DataMapperConfigInput({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const config = value ?? EMPTY_DATA_MAPPER_CONFIG;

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
