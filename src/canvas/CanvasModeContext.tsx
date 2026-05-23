import { createContext, useContext } from 'react';

export type CanvasMode = 'edit' | 'readOnly';

const Ctx = createContext<CanvasMode>('edit');

export const CanvasModeProvider = Ctx.Provider;

function useCanvasMode(): CanvasMode {
  return useContext(Ctx);
}

function useIsCanvasReadOnly(): boolean {
  return useContext(Ctx) === 'readOnly';
}
