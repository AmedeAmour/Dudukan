// App lock PIN. Stored only on this device, never sent anywhere, never kept in clear:
// PBKDF2-SHA256 with a random salt.
const key = (userId) => `dudukan_pin_${userId}`;
const failKey = (userId) => `dudukan_pin_fails_${userId}`;
export const MAX_PIN_ATTEMPTS = 5;
export const RELOCK_AFTER_MS = 2 * 60 * 1000;

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

const derive = async (pin, saltHex) => {
  const salt = new Uint8Array(saltHex.match(/.{2}/g).map((h) => parseInt(h, 16)));
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, material, 256);
  return toHex(bits);
};

export const hasPin = (userId) => {
  if (!userId) return false;
  try { return Boolean(JSON.parse(localStorage.getItem(key(userId)) || 'null')?.hash); } catch { return false; }
};

export const savePin = async (userId, pin) => {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  localStorage.setItem(key(userId), JSON.stringify({ salt, hash: await derive(pin, salt) }));
  localStorage.removeItem(failKey(userId));
};

export const clearPin = (userId) => {
  localStorage.removeItem(key(userId));
  localStorage.removeItem(failKey(userId));
};

export const failedAttempts = (userId) => Number(localStorage.getItem(failKey(userId)) || 0);

// Returns true when the PIN is right. Wrong tries are counted, also across reloads.
export const checkPin = async (userId, pin) => {
  const stored = JSON.parse(localStorage.getItem(key(userId)) || 'null');
  if (!stored?.hash) return true;
  const ok = (await derive(pin, stored.salt)) === stored.hash;
  if (ok) localStorage.removeItem(failKey(userId));
  else localStorage.setItem(failKey(userId), String(failedAttempts(userId) + 1));
  return ok;
};
