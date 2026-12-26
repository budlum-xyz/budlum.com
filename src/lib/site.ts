/** What the public pages say, in the language they were asked for. */
import { createContext, useContext } from 'react';
import { translate, type Key, type Language } from '../garden/l10n';

export type SiteWords = { language: Language; speak: (language: Language) => void; t: (key: Key, values?: Record<string, string | number>) => string };
export const Site = createContext<SiteWords>({ language: 'en', speak: () => undefined, t: (key, values) => translate('en', key, values) });
export const useSite = () => useContext(Site);
