import { useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import { SettingsDrawer, type SettingsDrawerProps } from './SettingsDrawer';

type Props = Omit<SettingsDrawerProps, 'open' | 'onClose'>;

export function SettingsDrawerTrigger(props: Props) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label="Flow settings"
        title="Flow settings"
        data-testid="settings-drawer-trigger"
        onClick={() => setOpen(true)}
        className="rounded-md border border-border bg-background px-2 py-1.5 text-sm font-medium text-foreground hover:bg-accent"
      >
        <Settings className="h-4 w-4" />
      </button>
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
