import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Delete, Lock } from 'lucide-react';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
export const PIN_LENGTH = 4;

// Full-screen 4-digit keypad. Calls onComplete(code) once 4 digits are typed.
const PinPad = ({ title, subtitle, error, busy, onComplete, footer }) => {
  const [code, setCode] = useState('');
  const [shake, setShake] = useState(0);

  useEffect(() => { if (error) { setCode(''); setShake((s) => s + 1); } }, [error]);

  const done = useRef(onComplete);
  useEffect(() => { done.current = onComplete; });

  const press = (k) => {
    if (busy || !k) return;
    if (k === 'del') { setCode((c) => c.slice(0, -1)); return; }
    setCode((c) => (c.length >= PIN_LENGTH ? c : c + k));
  };

  // 4 digits typed: hand the code over once, then clear.
  useEffect(() => {
    if (code.length !== PIN_LENGTH) return undefined;
    const t = setTimeout(() => { done.current(code); setCode(''); }, 120);
    return () => clearTimeout(t);
  }, [code]);

  // Physical keyboard too (desktop).
  useEffect(() => {
    const onKey = (e) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('del');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Rendered on <body> so no animated parent can shift it.
  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'var(--bg-main)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'safe center', overflowY: 'auto', padding: '24px 20px' }}>
      <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--navy)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '18px', flexShrink: 0 }}>
        <Lock size={26} />
      </div>
      <h1 style={{ fontSize: '22px', color: 'var(--navy)', marginBottom: '6px', textAlign: 'center' }}>{title}</h1>
      <p style={{ fontSize: '14px', color: error ? 'var(--accent-red)' : 'var(--text-light)', textAlign: 'center', minHeight: '20px', marginBottom: '26px', maxWidth: '300px', lineHeight: 1.4 }}>{error || subtitle}</p>

      <motion.div key={shake} animate={shake ? { x: [0, -10, 10, -6, 6, 0] } : {}} transition={{ duration: 0.35 }}
        style={{ display: 'flex', gap: '16px', marginBottom: '34px' }}>
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <span key={i} style={{ width: 14, height: 14, borderRadius: '50%', border: '2px solid var(--navy)', background: i < code.length ? 'var(--navy)' : 'transparent' }} />
        ))}
      </motion.div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 72px)', gap: '14px 22px' }}>
        {KEYS.map((k, i) => (k ? (
          <button key={i} type="button" onClick={() => press(k)} aria-label={k === 'del' ? 'Effacer' : k}
            style={{ width: 72, height: 72, borderRadius: '50%', border: 'none', background: k === 'del' ? 'transparent' : 'var(--white)', boxShadow: k === 'del' ? 'none' : 'var(--shadow-soft)', color: 'var(--navy)', fontSize: '26px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {k === 'del' ? <Delete size={24} /> : k}
          </button>
        ) : <span key={i} />))}
      </div>

      {footer && <div style={{ marginTop: '28px', textAlign: 'center' }}>{footer}</div>}
    </div>,
    document.body,
  );
};

export default PinPad;
