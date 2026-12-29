/** The language of the site: English for whoever comes, until they ask for the other one. The address keeps it from page to page. */
import { useCallback, useEffect, useState } from 'react';
import type { Language } from '../garden/l10n';
import { inAddress, toAddress } from './address';

export function useSpoken(): [Language, (language: Language) => void] {
  const [spoken, setSpoken] = useState<Language>('en');
  useEffect(() => { if (inAddress('lang') === 'tr') setSpoken('tr-TR'); }, []);
  const speak = useCallback((language: Language) => { setSpoken(language); toAddress('lang', language === 'en' ? null : 'tr'); }, []);
  return [spoken, speak];
}
