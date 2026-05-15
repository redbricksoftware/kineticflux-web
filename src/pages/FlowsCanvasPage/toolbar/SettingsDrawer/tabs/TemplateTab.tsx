import { SaveAsTemplateForm, type SaveAsTemplateFormProps } from '@/modals/SaveAsTemplateModal';

export type TemplateTabProps = Pick<SaveAsTemplateFormProps, 'flow' | 'onSaved'>;

export function TemplateTab(props: TemplateTabProps) {
  return <SaveAsTemplateForm {...props} />;
}
