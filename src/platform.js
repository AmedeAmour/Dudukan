// Where the app runs, and whether payment may be shown there.
import { useEffect, useState } from 'react';
import { supabase } from './supabaseClient';

const ANDROID_FLAG = 'dudukan_android_app';
const SWITCH_CACHE = 'dudukan_android_payments';

// The Play Store app (TWA) opens /?source=twa and Chrome sets an android-app:// referrer.
// Remembered for the session, because later pages no longer carry these hints.
export const isAndroidApp = () => {
  try {
    if (sessionStorage.getItem(ANDROID_FLAG) === '1') return true;
    const fromTwa = new URLSearchParams(window.location.search).get('source') === 'twa'
      || String(document.referrer || '').startsWith('android-app://');
    if (fromTwa) sessionStorage.setItem(ANDROID_FLAG, '1');
    return fromTwa;
  } catch {
    return false;
  }
};

// Remote switch (Admin > Paiement dans l'app Android). On the website, payment is always shown.
// In the Android app, while the switch cannot be read, the last known value is used; with none, payment is hidden.
export const useAndroidPaymentsAllowed = () => {
  const android = isAndroidApp();
  const [allowed, setAllowed] = useState(() => {
    if (!android) return true;
    return localStorage.getItem(SWITCH_CACHE) === '1';
  });
  useEffect(() => {
    if (!android) return undefined;
    let cancelled = false;
    supabase.from('app_settings').select('value').eq('key', 'android_payments').maybeSingle()
      .then(({ data, error }) => {
        if (cancelled || error) return;
        const on = data?.value?.enabled !== false;
        localStorage.setItem(SWITCH_CACHE, on ? '1' : '0');
        setAllowed(on);
      });
    return () => { cancelled = true; };
  }, [android]);
  return allowed;
};
