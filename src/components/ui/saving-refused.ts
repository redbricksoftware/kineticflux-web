import { createContext } from 'react';

/** Given by `EditsOf` and `RequirePermission`, read by `SaveButton`. */
export const SavingRefusedContext = createContext(false);
