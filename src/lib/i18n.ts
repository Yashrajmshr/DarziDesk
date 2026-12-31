import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

export type AppLang = 'en' | 'hi' | 'mr';

export const LANG_LABELS: Record<AppLang, string> = {
  en: 'EN',
  hi: 'हिं',
  mr: 'मर',
};

const DICTIONARY: Record<AppLang, Record<string, string>> = {
  en: {
    'nav.dashboard': 'Dashboard',
    'nav.pos': 'POS Billing',
    'nav.quick_intake': 'Quick Intake',
    'nav.orders': 'Orders & Board',
    'nav.customers': 'Customers',
    'nav.delivery': 'Pickup & Delivery',
    'nav.piece_rates': 'Piece Rates',
    'nav.inventory': 'Inventory',
    'nav.reports': 'Reports',
    'nav.settings': 'Settings',
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.offline_queued': 'Saved offline — will sync automatically when online.',
  },
  hi: {
    'nav.dashboard': 'डैशबोर्ड',
    'nav.pos': 'बिलिंग (POS)',
    'nav.quick_intake': 'त्वरित ऑर्डर',
    'nav.orders': 'ऑर्डर बोर्ड',
    'nav.customers': 'ग्राहक',
    'nav.delivery': 'पिकअप व डिलीवरी',
    'nav.piece_rates': 'पीस-रेट वेतन',
    'nav.inventory': 'इन्वेंटरी',
    'nav.reports': 'रिपोर्ट',
    'nav.settings': 'सेटिंग्स',
    'common.save': 'सहेजें',
    'common.cancel': 'रद्द करें',
    'common.offline_queued': 'ऑफ़लाइन सहेजा गया — इंटरनेट आने पर सिंक होगा।',
  },
  mr: {
    'nav.dashboard': 'डॅशबोर्ड',
    'nav.pos': 'बिलिंग (POS)',
    'nav.quick_intake': 'त्वरित ऑर्डर',
    'nav.orders': 'ऑर्डर बोर्ड',
    'nav.customers': 'ग्राहक',
    'nav.delivery': 'पिकअप व डिलिव्हरी',
    'nav.piece_rates': 'पीस-रेट पगार',
    'nav.inventory': 'इन्व्हेंटरी',
    'nav.reports': 'अहवाल',
    'nav.settings': 'सेटिंग्ज',
    'common.save': 'जतन करा',
    'common.cancel': 'रद्द करा',
    'common.offline_queued': 'ऑफलाइन जतन केले — ऑनलाइन आल्यावर सिंक होईल.',
  },
};

const STORAGE_KEY = 'darzidesk_lang';

export function getStoredLang(): AppLang {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    if (val === 'en' || val === 'hi' || val === 'mr') return val;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export function useTranslation() {
  const [lang, setLangState] = useState<AppLang>(getStoredLang);

  useEffect(() => {
    const onLangEvent = (e: Event) => {
      const custom = e as CustomEvent<AppLang>;
      if (custom.detail) setLangState(custom.detail);
    };
    window.addEventListener('darzidesk:lang', onLangEvent);
    return () => window.removeEventListener('darzidesk:lang', onLangEvent);
  }, []);

  const setLang = useCallback(async (next: AppLang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
      window.dispatchEvent(new CustomEvent('darzidesk:lang', { detail: next }));
    } catch {
      // ignore
    }
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      await supabase
        .from('profiles')
        .update({ preferred_lang: next })
        .eq('id', data.user.id);
    }
  }, []);

  const t = useCallback(
    (key: string, fallback?: string) => DICTIONARY[lang]?.[key] ?? DICTIONARY.en[key] ?? fallback ?? key,
    [lang]
  );

  return { lang, setLang, t };
}
