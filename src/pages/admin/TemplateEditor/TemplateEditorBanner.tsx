import { useTranslation } from 'react-i18next';
import type { TemplateScopeENUM } from '@kineticflux/shared-dto/enums/templateScope.enum';

interface Props {
  name: string;
  scope: TemplateScopeENUM;
  orgName: string | null;
}

export function TemplateEditorBanner({ name, scope, orgName }: Props) {
  const { t } = useTranslation('admin');
  return (
    <div className="flex items-center gap-2 rounded bg-amber-50 px-3 py-2 text-sm">
      <span className="font-semibold">{t('templateEditor.banner.editing')}</span>
      <span>{name}</span>
      <span className="rounded bg-amber-200 px-1.5 py-0.5 text-xs font-medium">{scope}</span>
      {orgName && <span className="text-zinc-500">· {orgName}</span>}
    </div>
  );
}
