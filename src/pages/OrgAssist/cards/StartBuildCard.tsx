import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { PrimaryButton } from '@/components/ui';
import type { StartFlowBuildResult } from './cardTypes';

interface StartBuildCardProps {
  result: StartFlowBuildResult;
}

export function StartBuildCard({ result }: StartBuildCardProps) {
  const { t } = useTranslation('org-assist');
  const navigate = useNavigate();

  const handleOpen = () => {
    void navigate(`/flows/${result.flowId}`, {
      state: { assistSeedPrompt: result.seedPrompt },
    });
  };

  return (
    <div className="my-2 rounded-lg border border-border bg-card-bg shadow-sm p-3">
      <p className="text-sm text-fg mb-3">
        {t('cards.startBuild.created', { name: result.name })}
      </p>
      <PrimaryButton type="button" onClick={handleOpen}>
        {t('cards.startBuild.openAndBuild')}
      </PrimaryButton>
    </div>
  );
}
