import { createClient } from '@supabase/supabase-js';

const cleanEnvValue = (value) => {
  return typeof value === 'string' ? value.replace(/^\uFEFF/, '').trim() : value;
};

const supabaseUrl = cleanEnvValue(import.meta.env.VITE_SUPABASE_URL);
// Trying both ANON_KEY and PUBLISHABLE_KEY based on what was in the .env
const supabaseAnonKey = cleanEnvValue(
  import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
);

// Local development only: localStorage.dudukan_simulate_offline = '1' makes every server call fail, to test offline mode.
const devFetch = (...args) => (localStorage.getItem('dudukan_simulate_offline') === '1'
  ? Promise.reject(new TypeError('Failed to fetch'))
  : fetch(...args));

export const supabase = createClient(supabaseUrl, supabaseAnonKey, import.meta.env.DEV ? { global: { fetch: devFetch } } : undefined);

// Slow or missing network: give up after `ms` so the app can open with the data stored on the phone.
export const withTimeout = (promise, ms = 3000) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new TypeError('Failed to fetch (timeout)')), ms)),
]);
