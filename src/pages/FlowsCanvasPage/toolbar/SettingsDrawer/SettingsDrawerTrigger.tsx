import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Settings } from 'lucide-react';
import { SettingsDrawer, type SettingsDrawerProps } from './SettingsDrawer';
import { PillQuietButton } from '../pill/pillAtoms';

type Props = Omit<SettingsDrawerProps, 'open' | 'onClose'>;

export function SettingsDrawerTrigger(props: Props) {
  const { t } = useTranslation('canvas');
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <PillQuietButton
        ref={triggerRef}
        iconOnly
        aria-label={t('settings.ariaLabel')}
        title={t('settings.ariaLabel')}
        data-testid="settings-drawer-trigger"
        onClick={() => setOpen(true)}
      >
        <Settings className="h-4 w-4" />
      </PillQuietButton>
      <SettingsDrawer
        {...props}
        open={open}
        onClose={() => {
          setOpen(false);
          // Return focus to the gear button on close.
          // Use setTimeout(0) so focus is applied after Radix finishes its
          // close cycle; rAF is not flushed in jsdom test environments.
          setTimeout(() => triggerRef.current?.focus(), 0);
        }}
      />
    </>
  );
}
