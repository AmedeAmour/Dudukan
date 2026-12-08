import { useState } from 'react';
import { useFinance } from '../context/FinanceContext';
import { Wallet, ArrowRight, ArrowLeft, Briefcase, Store } from 'lucide-react';
import { motion } from 'framer-motion';

const currencies = [
  { code: 'XOF', locale: 'fr-FR', name: 'Franc CFA (BCEAO)' },
  { code: 'XAF', locale: 'fr-FR', name: 'Franc CFA (BEAC)' },
  { code: 'GNF', locale: 'fr-GN', name: 'Franc Guinéen (GNF)' },
  { code: 'CDF', locale: 'fr-CD', name: 'Franc Congolais (CDF)' },
  { code: 'NGN', locale: 'en-NG', name: 'Naira Nigérian (NGN)' },
  { code: 'GHS', locale: 'en-GH', name: 'Cedi Ghanéen (GHS)' },
  { code: 'KES', locale: 'en-KE', name: 'Shilling Kényan (KES)' },
  { code: 'ZAR', locale: 'en-ZA', name: 'Rand Sud-Africain (ZAR)' },
  { code: 'MAD', locale: 'ar-MA', name: 'Dirham Marocain (MAD)' },
  { code: 'DZD', locale: 'ar-DZ', name: 'Dinar Algérien (DZD)' },
  { code: 'TND', locale: 'ar-TN', name: 'Dinar Tunisien (TND)' },
  { code: 'EGP', locale: 'ar-EG', name: 'Livre Égyptienne (EGP)' },
  { code: 'ETB', locale: 'am-ET', name: 'Birr Éthiopien (ETB)' },
  { code: 'RWF', locale: 'rw-RW', name: 'Franc Rwandais (RWF)' },
  { code: 'MUR', locale: 'en-MU', name: 'Roupie Mauricienne (MUR)' },
  { code: 'EUR', locale: 'fr-FR', name: 'Euro (€)' },
  { code: 'USD', locale: 'en-US', name: 'Dollar ($)' },
];

const PROFILES = [
  { id: 'salarie', Icon: Briefcase, title: 'Salarié', desc: 'Je reçois un salaire chaque mois.' },
  { id: 'independant', Icon: Store, title: 'Travailleur indépendant', desc: 'Commerce, petits boulots, revenus qui varient.' },
];

const BackButton = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    style={{ background: 'none', border: 'none', color: 'var(--text-light)', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '20px', cursor: 'pointer', padding: 0, fontSize: '14px' }}
  >
    <ArrowLeft size={18} /> Retour
  </button>
);

const Onboarding = () => {
  const { setSalary, setOnboarded, currency, setCurrency, setProfileType, addIncome } = useFinance();
  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState(null);
  const [inputValue, setInputValue] = useState('');
  const isIndep = profile === 'independant';

  const finish = () => {
    const amount = parseFloat(inputValue) || 0;
    setProfileType(profile);
    if (isIndep) {
      setSalary(0);
      if (amount > 0) addIncome({ amount, note: 'Fonds de départ' });
    } else {
      setSalary(amount);
    }
    setOnboarded(true);
  };

  return (
    <div className="app-container pre-home-screen" style={{ padding: '40px 20px', display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: '100vh' }}>
      {step === 1 && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="fade-in"
        >
          <div style={{ textAlign: 'center', marginBottom: '40px' }}>
            <div style={{
              width: '80px',
              height: '80px',
              margin: '0 auto 24px',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center'
            }}>
              <img src="/logo.png" alt="Dudukan Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </div>
            <h1 style={{ fontSize: '32px', marginBottom: '16px' }}>Bienvenue sur Dudukan</h1>
            <p style={{ color: 'var(--text-light)', fontSize: '16px', lineHeight: '1.6' }}>
              L'assistant intelligent qui vous aide à mieux gérer votre argent, que vous soyez salarié ou indépendant.
            </p>
          </div>

          <div className="card" style={{ padding: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px', marginBottom: '20px' }}>
              <div style={{ background: 'var(--emerald-light)', padding: '10px', borderRadius: '12px', color: 'var(--emerald)' }}>
                <Wallet size={24} />
              </div>
              <div>
                <h3 style={{ fontSize: '18px', marginBottom: '4px' }}>Planification Intelligente</h3>
                <p style={{ color: 'var(--text-light)', fontSize: '14px' }}>Donnez une mission à chaque unité de votre monnaie, quel que soit votre type de revenu.</p>
              </div>
            </div>
          </div>

          <button className="btn-primary" onClick={() => setStep(2)} style={{ marginTop: '20px' }}>
            Commencer <ArrowRight size={20} />
          </button>
        </motion.div>
      )}

      {step === 2 && (
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          className="fade-in"
        >
          <BackButton onClick={() => setStep(1)} />
          <h2 style={{ fontSize: '28px', marginBottom: '12px' }}>Quelle est votre situation ?</h2>
          <p style={{ color: 'var(--text-light)', marginBottom: '32px' }}>
            Dudukan s'adapte à votre façon de gagner de l'argent.
          </p>

          {PROFILES.map(({ id, Icon, title, desc }) => (
            <button
              key={id}
              type="button"
              className="card"
              onClick={() => { setProfile(id); setInputValue(''); setStep(3); }}
              style={{ width: '100%', textAlign: 'left', padding: '20px', display: 'flex', alignItems: 'center', gap: '16px', cursor: 'pointer', border: '1.5px solid #E5E7EB', marginBottom: '16px', font: 'inherit', color: 'inherit' }}
            >
              <div style={{ background: 'var(--emerald-light)', padding: '12px', borderRadius: '12px', color: 'var(--emerald)' }}>
                <Icon size={26} />
              </div>
              <div style={{ flex: 1 }}>
                <h3 style={{ fontSize: '18px', marginBottom: '4px' }}>{title}</h3>
                <p style={{ color: 'var(--text-light)', fontSize: '14px' }}>{desc}</p>
              </div>
              <ArrowRight size={20} color="var(--text-light)" />
            </button>
          ))}
        </motion.div>
      )}

      {step === 3 && (
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          className="fade-in"
        >
          <BackButton onClick={() => setStep(2)} />
          <h2 style={{ fontSize: '28px', marginBottom: '12px' }}>
            {isIndep ? 'Combien avez-vous en ce moment ?' : 'Quel est votre salaire ?'}
          </h2>
          <p style={{ color: 'var(--text-light)', marginBottom: '32px' }}>
            {isIndep
              ? "Comptez tout l'argent dont vous disposez aujourd'hui : espèces, Mobile Money, banque. Dudukan part de là."
              : 'Renseignez votre salaire mensuel : Dudukan organise votre mois à partir de ce montant.'}
          </p>

          <div style={{ marginBottom: '24px' }}>
            <label className="label">Votre monnaie</label>
            <select
              value={currency.code}
              onChange={(e) => {
                const selected = currencies.find(c => c.code === e.target.value);
                setCurrency(selected);
              }}
              style={{
                width: '100%',
                padding: '14px',
                borderRadius: '12px',
                border: '1.5px solid #E5E7EB',
                fontSize: '16px',
                background: 'white',
                marginBottom: '20px'
              }}
            >
              {currencies.map(c => (
                <option key={c.code} value={c.code}>{c.name}</option>
              ))}
            </select>
          </div>

          <div style={{ marginBottom: '32px' }}>
            <label className="label">{isIndep ? 'Fonds disponibles actuellement' : 'Salaire mensuel'}</label>
            <div style={{ position: 'relative' }}>
              <input
                type="number"
                inputMode="numeric"
                placeholder={isIndep ? 'Ex: 25 000' : 'Ex: 150 000'}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                style={{ fontSize: '24px', fontWeight: 'bold', padding: '20px', paddingRight: '80px' }}
              />
              <span style={{ position: 'absolute', right: '20px', top: '50%', transform: 'translateY(-50%)', fontWeight: 'bold', color: 'var(--navy)' }}>
                {currency.code}
              </span>
            </div>
            <p style={{ color: 'var(--text-light)', fontSize: '12px', marginTop: '8px' }}>
              {isIndep
                ? 'Vous ajouterez vos rentrées au fur et à mesure, quand vous encaissez.'
                : 'Vous pourrez le modifier à tout moment dans les réglages.'}
            </p>
          </div>

          <button className="btn-primary" onClick={finish}>
            {isIndep ? 'Commencer avec ce montant' : 'Organiser mon mois'}
          </button>

          <p style={{ textAlign: 'center', marginTop: '24px', fontSize: '12px', color: 'var(--text-light)' }}>
            Vos données sont stockées localement et restent privées.
          </p>
        </motion.div>
      )}
    </div>
  );
};

export default Onboarding;
