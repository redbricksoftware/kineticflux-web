import { createContext } from 'react';

/**
 * Which version the canvas shows. The flow of the query can be another one: just after a save it is still
 * the one before. Null outside the canvas.
 */
export const ShownVersionContext = createContext<(() => string | null) | null>(null);
