import { SecretPicker } from '@/components/SecretPicker/SecretPicker';

interface Props {
  organizationId: string;
  value: unknown;
  onChange: (secretRefId: string) => void;
}

export function SecretInput({ organizationId, value, onChange }: Props) {
  const v = typeof value === 'string' ? value : undefined;
  return <SecretPicker organizationId={organizationId} value={v} onChange={onChange} />;
}
