import { useEffect, useRef, useState } from 'react';
import PinPad from './PinPad';
import { hasPin, checkPin, clearPin, failedAttempts, MAX_PIN_ATTEMPTS, RELOCK_AFTER_MS } from '../security/pin';

// Shows the PIN screen when the app opens and after 2 minutes in the background.
const AppLock = ({ user, onSignOut, children }) => {
  const userId = user?.id;
  const [locked, setLocked] = useState(() => hasPin(userId));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hiddenAt = useRef(null);

  useEffect(() => { setLocked(hasPin(userId)); }, [userId]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now();
      else if (hiddenAt.current && Date.now() - hiddenAt.current > RELOCK_AFTER_MS && hasPin(userId)) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [userId]);

  const forgot = async () => {
    // Back to the password: the PIN is removed on this device, data stays safe on the account.
    clearPin(userId);
    await onSignOut();
  };

  const submit = async (code) => {
    setBusy(true);
    const ok = await checkPin(userId, code);
    setBusy(false);
    if (ok) { setError(''); setLocked(false); return; }
    const left = MAX_PIN_ATTEMPTS - failedAttempts(userId);
    if (left <= 0) { await forgot(); return; }
    setError(`Code incorrect. ${left} essai${left > 1 ? 's' : ''} restant${left > 1 ? 's' : ''}.`);
  };

  if (!locked) return children;
  return (
    <PinPad title="Entrez votre code" subtitle="Votre code Dudukan à 4 chiffres" error={error} busy={busy} onComplete={submit}
      footer={(
        <button type="button" onClick={forgot} style={{ background: 'none', border: 'none', color: 'var(--text-light)', fontSize: '13px', textDecoration: 'underline', cursor: 'pointer' }}>
          Code oublié ? Se reconnecter avec le mot de passe
        </button>
      )} />
  );
};

export default AppLock;
