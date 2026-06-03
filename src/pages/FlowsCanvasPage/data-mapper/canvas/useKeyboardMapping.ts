import { useContext } from 'react';
import { KeyboardMappingCtx, type KeyboardMappingState } from './keyboardMappingState';

/**
 * R3 finding #19: hook to consume the keyboard mapping context.
 * Kept in a separate .ts file (not .tsx) to satisfy react-refresh/only-export-components.
 */
export function useKeyboardMapping(): KeyboardMappingState {
  const ctx = useContext(KeyboardMappingCtx);
  if (!ctx) throw new Error('useKeyboardMapping must be used within KeyboardMappingProvider');
  return ctx;
}
