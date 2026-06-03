/**
 * Shared type and context object for the keyboard mapping affordance.
 * Split into a separate .ts file so the context provider component and the
 * useKeyboardMapping hook can each be in their own file, satisfying the
 * react-refresh/only-export-components lint rule.
 */
import { createContext } from 'react';

export interface KeyboardMappingState {
  /** The source field path currently "picked up" for keyboard mapping, or null. */
  pickedSourcePath: string | null;
  pickUp: (sourcePath: string) => void;
  mapTo: (targetPath: string, onCreateMapping: (s: string, t: string) => void) => void;
  cancel: () => void;
  /** Announcement text for the aria-live region. */
  announcement: string;
}

export const KeyboardMappingCtx = createContext<KeyboardMappingState | null>(null);
