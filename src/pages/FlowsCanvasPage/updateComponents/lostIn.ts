import type { ComponentNodeData } from '@kineticflux/shared-dto/components/component-node.dto';
import type { StepUpgrade, UpgradeChange } from '@/api/flows/componentUpgrade';

/** An empty field or an empty list is no loss. */
export const isEmpty = (value: unknown): boolean =>
  value === null || value === undefined || (typeof value === 'string' ? value.trim() === '' : typeof value === 'object' && Object.keys(value).length === 0);

/** The values that an update takes away. svc leaves out secrets, so they are read from the step itself. */
export const lostIn = (step: StepUpgrade, before: ComponentNodeData | undefined): UpgradeChange[] =>
  step.changes.filter((change) => change.kind === 'removed' && !isEmpty(before?.[change.input]));
