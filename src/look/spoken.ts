/** The language of the site: English for whoever comes, until they ask for the other one. The address keeps it from page to page. */
import { useCallback, useEffect, useState } from 'react';
import type { Language } from '../garden/l10n';

export function useSpoken(): [Language, (language: Language) => void] {
  const [spoken, setSpoken] = useState<Language>('en');
  useEffect(() => { if (new URLSearchParams(window.location.search).get('lang') === 'tr') setSpoken('tr-TR'); }, []);
  const speak = useCallback((language: Language) => {
    setSpoken(language); const address = new URL(window.location.href); if (language === 'en') address.searchParams.delete('lang'); else address.searchParams.set('lang', 'tr');
    window.history.replaceState(window.history.state, '', address);
  }, []);
  return [spoken, speak];
}
