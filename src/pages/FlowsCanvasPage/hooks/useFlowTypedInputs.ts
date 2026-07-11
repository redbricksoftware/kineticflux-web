import { useNodes } from '@xyflow/react';
import type { FlowIoFieldDTO } from '@kineticflux/shared-dto/runs/flowInterface.dto';

/**
 * Detects whether the flow has a typed-input trigger with declared fields.
 * Extracted from the identical blocks in TestRunButton and RunButton so the
 * pill's run-published overflow action can reuse it.
 */
export function useFlowTypedInputs(): {
  inputFields: FlowIoFieldDTO[];
  hasTypedInputs: boolean;
} {
  const nodes = useNodes();
  const inputTriggerNode = nodes.find(
    (n) => (n.data as Record<string, unknown>)?.componentId === 'generic.flow_input_trigger',
  );
  const inputFields: FlowIoFieldDTO[] = Array.isArray(
    (inputTriggerNode?.data as Record<string, unknown> | undefined)?.__inputs,
  )
    ? ((inputTriggerNode!.data as Record<string, unknown>).__inputs as FlowIoFieldDTO[])
    : [];
  return { inputFields, hasTypedInputs: inputFields.length > 0 };
}
