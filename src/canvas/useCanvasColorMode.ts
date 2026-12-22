import type { ColorMode } from '@xyflow/react';
import { useThemeStore } from '@/stores/themeStore';

/**
 * The app's theme preference for React Flow. Pass it as `forceColorMode` on
 * every `<ReactFlow>`: without it the canvas follows the operating system, even
 * when the user has picked the other theme in the app. `undefined` means
 * "follow the system", which is what the app does for the same preference.
 */
export function useCanvasColorMode(): ColorMode | undefined {
  const pref = useThemeStore((s) => s.pref);
  return pref === 'system' ? undefined : pref;
}
