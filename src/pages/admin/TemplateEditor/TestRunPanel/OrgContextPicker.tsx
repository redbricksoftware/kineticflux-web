import { useTranslation } from 'react-i18next';

interface OrgOption {
  orgId: string;
  orgName: string;
}

interface Props {
  options: OrgOption[];
  value: string | null;
  onChange: (orgId: string) => void;
}

export function OrgContextPicker({ options, value, onChange }: Props) {
  const { t } = useTranslation('admin');
  if (options.length === 0) return null;
  if (options.length === 1) {
    return (
      <div className="text-sm text-zinc-600">
        {t('templateEditor.orgPicker.singleOrg', { orgName: options[0]!.orgName })}
      </div>
    );
  }
  return (
    <label className="flex items-center gap-2 text-sm">
      <span>{t('templateEditor.orgPicker.label')}</span>
      <select
        className="rounded border border-zinc-300 p-1 text-sm"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.orgId} value={o.orgId}>
            {o.orgName}
          </option>
        ))}
      </select>
    </label>
  );
}
