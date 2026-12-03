import { useState } from 'react';
import PinPad from './PinPad';
import { checkPin, savePin, clearPin } from '../security/pin';

// mode: 'create' | 'change' | 'remove'. Steps: (current) -> new -> confirm.
const PinSettingsFlow = ({ userId, mode, onDone }) => {
  const [step, setStep] = useState(mode === 'create' ? 'new' : 'current');
  const [first, setFirst] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handle = async (code) => {
    setError('');
    if (step === 'current') {
      setBusy(true);
      const ok = await checkPin(userId, code);
      setBusy(false);
      if (!ok) { setError('Code actuel incorrect.'); return; }
      if (mode === 'remove') { clearPin(userId); onDone('Code PIN désactivé.'); return; }
      setStep('new');
      return;
    }
    if (step === 'new') { setFirst(code); setStep('confirm'); return; }
    if (code !== first) { setFirst(''); setStep('new'); setError('Les deux codes sont différents. Recommencez.'); return; }
    setBusy(true);
    await savePin(userId, code);
    setBusy(false);
    onDone(mode === 'create' ? 'Code PIN activé. Il sera demandé à chaque ouverture.' : 'Code PIN changé.');
  };

  const texts = {
    current: ['Code actuel', 'Entrez votre code PIN actuel'],
    new: [mode === 'create' ? 'Choisissez un code' : 'Nouveau code', '4 chiffres, faciles à retenir pour vous seul'],
    confirm: ['Confirmez le code', 'Entrez le même code une deuxième fois'],
  };
  const [title, subtitle] = texts[step];

  return (
    <PinPad key={step} title={title} subtitle={subtitle} error={error} busy={busy} onComplete={handle}
      footer={(
        <button type="button" onClick={() => onDone('')} style={{ background: 'none', border: 'none', color: 'var(--text-light)', fontSize: '14px', cursor: 'pointer' }}>
          Annuler
        </button>
      )} />
  );
};

export default PinSettingsFlow;
