import { FlowInfoForm, type FlowInfoFormProps } from '@/modals/FlowInfoModal/FlowInfoModal';

export type InfoTabProps = Pick<
  FlowInfoFormProps,
  'organizationId' | 'flowId' | 'initialName' | 'initialDescription' | 'initialIcon' | 'initialGradient' | 'onCancel' | 'onSaved'
>;

export function InfoTab(props: InfoTabProps) {
  return <FlowInfoForm {...props} />;
}
