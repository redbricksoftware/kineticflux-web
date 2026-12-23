import { createContext } from 'react';

/** The id of the label's text, for a control that names itself: the row is only the group around it. */
export const InputLabelContext = createContext<string | undefined>(undefined);
