import { createContext } from 'react';

/** The nonce of this response's content security policy (S14), given by the server entry to the scripts the page
 * renders. In the browser it is undefined: the scripts are already loaded. */
export const Nonce = createContext<string | undefined>(undefined);
