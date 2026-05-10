import { useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { useLockedOrgsForBanner } from '@/api/orgVault';
import { VerifyTokenModal } from '@/pages/settings/VaultSettingsPage/wizards/VerifyTokenModal';

export function VaultLockBanner() {
  const { t } = useTranslation('vault');
  const { orgs } = useLockedOrgsForBanner();
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  if (orgs.length === 0) return null;

  return (
    <>
      <div
        role="alert"
        className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 flex items-center justify-between"
      >
        {orgs.length === 1 && orgs[0] ? (
          <span>
            <Trans
              i18nKey="globalBanner.singleOrg"
              t={t}
              values={{ orgName: orgs[0].orgName }}
              components={{ strong: <strong /> }}
            />
          </span>
        ) : (
          <span>
            <Trans
              i18nKey="globalBanner.multiOrg"
              t={t}
              values={{ count: orgs.length }}
              components={{ strong: <strong /> }}
            />
          </span>
        )}
        {orgs.length === 1 && orgs[0] ? (
          <button
            type="button"
            onClick={() => setActiveOrgId(orgs[0]!.orgId)}
            className="rounded bg-zinc-900 px-3 py-1 text-xs text-white"
          >
            {t('globalBanner.cta')}
          </button>
        ) : (
          <div className="relative">
            <button
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
              className="rounded bg-zinc-900 px-3 py-1 text-xs text-white"
            >
              {t('globalBanner.cta')}
            </button>
            {pickerOpen && (
              <ul className="absolute right-0 mt-1 rounded border border-zinc-200 bg-white text-xs shadow z-50 min-w-[12rem]">
                {orgs.map((o) => (
                  <li key={o.orgId}>
                    <button
                      type="button"
                      className="block w-full px-3 py-2 text-left hover:bg-zinc-50"
                      onClick={() => {
                        setActiveOrgId(o.orgId);
                        setPickerOpen(false);
                      }}
                    >
                      {o.orgName}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {activeOrgId && (
        <VerifyTokenModal open orgId={activeOrgId} onClose={() => setActiveOrgId(null)} />
      )}
    </>
  );
}
