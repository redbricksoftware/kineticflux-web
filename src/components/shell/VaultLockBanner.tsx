import { useState } from 'react';
import { useTranslation, Trans } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { useLockedOrgsForBanner } from '@/api/orgVault';
import { VerifyTokenModal } from '@/modals/VerifyTokenModal/VerifyTokenModal';
import { PrimaryButton } from '@/components/ui';

const vaultPath = (orgId: string) => `/organizations/${orgId}/settings/vault`;

export function VaultLockBanner() {
  const { t } = useTranslation('vault');
  const { orgs, unfinished } = useLockedOrgsForBanner();
  const { pathname } = useLocation();
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <>
      {/* Not on the page of the vault: it says so itself, also while the rotation is being prepared there. */}
      {unfinished.filter((o) => pathname !== vaultPath(o.orgId)).map((o) => (
        <div key={o.orgId} role="alert" className="flex items-center justify-between border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          <span>{t('globalBanner.unfinishedRotation', { orgName: o.orgName })}</span>
          <Link to={vaultPath(o.orgId)} className="font-medium underline">{t('globalBanner.openVault')}</Link>
        </div>
      ))}
      {orgs.length > 0 && <div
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
          <PrimaryButton
            type="button"
            onClick={() => {
              const org = orgs[0];
              if (org) setActiveOrgId(org.orgId);
            }}
          >
            {t('globalBanner.cta')}
          </PrimaryButton>
        ) : (
          <div className="relative">
            <PrimaryButton
              type="button"
              onClick={() => setPickerOpen((v) => !v)}
            >
              {t('globalBanner.cta')}
            </PrimaryButton>
            {pickerOpen && (
              <ul className="absolute right-0 mt-1 rounded-lg border border-zinc-950/10 bg-white text-xs shadow-lg z-50 min-w-[12rem] dark:border-white/10 dark:bg-zinc-900">
                {orgs.map((o) => (
                  <li key={o.orgId}>
                    <button
                      type="button"
                      className="block w-full px-3 py-2 text-left text-zinc-950 hover:bg-zinc-50 dark:text-white dark:hover:bg-zinc-800"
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
      </div>}
      {activeOrgId && (
        <VerifyTokenModal open orgId={activeOrgId} onClose={() => setActiveOrgId(null)} />
      )}
    </>
  );
}
