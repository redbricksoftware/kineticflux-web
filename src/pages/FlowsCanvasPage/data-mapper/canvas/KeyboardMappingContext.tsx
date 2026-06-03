import { useState, useCallback, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardMappingCtx } from './keyboardMappingState';

/**
 * R3 finding #19: minimal keyboard-operable mapping affordance.
 *
 * Interaction model:
 *   1. Focus a source Pip → press Enter/Space to "pick up" the source field.
 *      An aria-live region announces "Pick up field for keyboard mapping".
 *   2. Focus a target Pip → press Enter/Space to complete the mapping.
 *      An aria-live region announces "Map <source> to this field".
 *   3. Press Escape at any point to cancel.
 *
 * This is intentionally minimal (Phase 1 scope). Full keyboard DnD parity
 * (reachable entirely without a pointer) is deferred — tracked as a follow-up.
 * What ships here: the pick-up/drop keyboard path so power users can map
 * fields without reaching for the mouse.
 */

export function KeyboardMappingProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { t } = useTranslation('canvas');
  const [pickedSourcePath, setPickedSourcePath] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const pickUp = useCallback((sourcePath: string) => {
    setPickedSourcePath(sourcePath);
    setAnnouncement(t('dataMapper.keyboard.pickUp'));
  }, [t]);

  const mapTo = useCallback((targetPath: string, onCreateMapping: (s: string, tgt: string) => void) => {
    if (!pickedSourcePath) return;
    onCreateMapping(pickedSourcePath, targetPath);
    setAnnouncement(t('dataMapper.keyboard.mapTo', { source: pickedSourcePath }));
    setPickedSourcePath(null);
  }, [pickedSourcePath, t]);

  const cancel = useCallback(() => {
    setPickedSourcePath(null);
    setAnnouncement(t('dataMapper.keyboard.cancel'));
  }, [t]);

  return (
    <KeyboardMappingCtx.Provider value={{ pickedSourcePath, pickUp, mapTo, cancel, announcement }}>
      {children}
      {/* Aria-live region for announcing keyboard mapping state changes */}
      <div role="status" aria-live="polite" aria-atomic className="sr-only">
        {announcement}
      </div>
    </KeyboardMappingCtx.Provider>
  );
}
