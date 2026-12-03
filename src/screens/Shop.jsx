import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Store, TrendingUp, TrendingDown, Wallet, Trash2, Lightbulb } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { shopStats, shopInsights, SHOP_TYPES } from '../shop/shopStats';

const TYPE_STYLE = {
  sale: { color: 'var(--emerald)', bg: 'var(--emerald-light)', icon: TrendingUp },
  purchase: { color: 'var(--accent-orange)', bg: 'rgba(245, 158, 11, 0.1)', icon: TrendingDown },
  charge: { color: 'var(--accent-red)', bg: 'rgba(239, 68, 68, 0.08)', icon: TrendingDown },
  payout: { color: 'var(--accent-blue)', bg: 'rgba(59, 130, 246, 0.08)', icon: Wallet },
};
const TONE_COLOR = { good: 'var(--emerald)', warn: 'var(--accent-orange)', info: 'var(--accent-blue)' };
const todayInput = () => new Date().toISOString().slice(0, 10);

const Shop = ({ onBack }) => {
  const { shop = [], addItem, removeItem, addIncome, formatCurrency: m } = useFinance();
  const [type, setType] = useState('sale');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayInput);
  const [count, setCount] = useState(3);
  const [notice, setNotice] = useState('');
  const [confirmId, setConfirmId] = useState(null);

  const s = useMemo(() => shopStats(shop), [shop]);
  const insights = useMemo(() => shopInsights(s, shop, m), [s, shop, m]);
  const history = useMemo(() => [...shop].sort((a, b) => new Date(b.date) - new Date(a.date)), [shop]);

  const submit = (e) => {
    e.preventDefault();
    const val = parseFloat(amount);
    if (!(val > 0)) return;
    const when = date === todayInput() ? new Date().toISOString() : new Date(`${date}T12:00:00`).toISOString();
    addItem('shop', { type, amount: val, note: note.trim(), date: when });
    // Paying yourself moves the money into the personal budget.
    if (type === 'payout') addIncome({ amount: val, note: note.trim() || 'Versement de mon commerce', date: when });
    setNotice(`${SHOP_TYPES[type].label} de ${m(val)} enregistré${type === 'sale' || type === 'charge' ? 'e' : ''}.`);
    setAmount(''); setNote(''); setDate(todayInput());
    setTimeout(() => setNotice(''), 3000);
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="free-screen" style={{ padding: '24px 20px 110px' }}>
      <header style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '12px' }}>
        <button type="button" aria-label="Retour" onClick={onBack}
          style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--white)', border: 'none', boxShadow: 'var(--shadow-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--navy)', flexShrink: 0 }}>
          <ArrowLeft size={20} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontSize: '24px' }}>Mon commerce</h1>
          <p style={{ color: 'var(--text-light)', fontSize: '14px' }}>Ventes, achats et bénéfice</p>
        </div>
      </header>

      <div className="card free-hero-card" style={{ background: 'var(--navy)', color: 'white', border: 'none' }}>
        <p style={{ opacity: 0.8, fontSize: '14px', marginBottom: '6px' }}>Bénéfice du mois</p>
        <h2 className="free-money free-money-hero" style={{ color: 'white', fontSize: '30px', marginBottom: '16px', overflowWrap: 'anywhere' }}>{m(s.profit)}</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: '12px', opacity: 0.7 }}>Ventes</p>
            <p className="free-money" style={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{m(s.sales)}</p>
          </div>
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: '12px', opacity: 0.7 }}>Achats et charges</p>
            <p className="free-money" style={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{m(s.purchases + s.charges)}</p>
          </div>
        </div>
      </div>

      <div className="free-metric-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
        <div className="card free-metric-card" style={{ margin: 0 }}>
          <p style={{ color: 'var(--text-light)', fontSize: '12px', marginBottom: '4px' }}>Vendu aujourd'hui</p>
          <h3 className="free-money" style={{ fontSize: '18px', overflowWrap: 'anywhere' }}>{m(s.todaySales)}</h3>
        </div>
        <div className="card free-metric-card" style={{ margin: 0 }}>
          <p style={{ color: 'var(--text-light)', fontSize: '12px', marginBottom: '4px' }}>Argent en caisse</p>
          <h3 className="free-money" style={{ fontSize: '18px', overflowWrap: 'anywhere', color: s.cash < 0 ? 'var(--accent-red)' : 'var(--navy)' }}>{m(s.cash)}</h3>
        </div>
      </div>

      <form className="card" onSubmit={submit}>
        <h3 style={{ fontSize: '17px', marginBottom: '12px' }}>Enregistrer</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
          {Object.entries(SHOP_TYPES).map(([id, t]) => (
            <button key={id} type="button" onClick={() => setType(id)}
              style={{ padding: '10px 8px', borderRadius: '12px', fontSize: '13px', fontWeight: 600, cursor: 'pointer', border: type === id ? '1.5px solid var(--emerald)' : '1.5px solid #E5E7EB', background: type === id ? 'var(--emerald-light)' : 'var(--white)', color: 'var(--navy)' }}>
              {id === 'payout' ? 'Me verser de l’argent' : t.label}
            </button>
          ))}
        </div>
        <input type="number" inputMode="numeric" placeholder="Montant" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ marginBottom: '10px' }} />
        <input type="text" placeholder={type === 'sale' ? 'Quoi ? (facultatif)' : type === 'charge' ? 'Loyer, transport, électricité…' : 'Note (facultatif)'} value={note} onChange={(e) => setNote(e.target.value)} style={{ marginBottom: '10px' }} />
        <input type="date" value={date} max={todayInput()} onChange={(e) => setDate(e.target.value || todayInput())} style={{ marginBottom: '12px' }} />
        {type === 'payout' && <p style={{ fontSize: '12px', color: 'var(--text-light)', lineHeight: 1.5, marginBottom: '10px' }}>Ce montant sort de la caisse du commerce et entre dans votre budget personnel.</p>}
        <button type="submit" className="btn-primary" style={{ background: 'var(--emerald)' }}>Enregistrer</button>
        {notice && <p style={{ fontSize: '13px', color: 'var(--emerald)', fontWeight: 600, marginTop: '10px' }}>{notice}</p>}
      </form>

      {insights.length > 0 && (
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <Lightbulb size={18} color="var(--emerald)" />
            <h3 style={{ fontSize: '17px' }}>Ce que disent vos chiffres</h3>
          </div>
          {insights.map((i) => (
            <p key={i.text} style={{ fontSize: '13px', lineHeight: 1.5, color: 'var(--text-main)', padding: '8px 0', borderTop: '1px solid #F3F4F6' }}>
              <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: TONE_COLOR[i.tone], marginRight: 8 }} />{i.text}
            </p>
          ))}
        </div>
      )}

      <div style={{ marginTop: '24px' }}>
        <h3 style={{ fontSize: '18px', marginBottom: '14px' }}>Historique</h3>
        {history.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', color: 'var(--text-light)', fontSize: '14px' }}>
            <Store size={28} style={{ margin: '0 auto 8px', display: 'block' }} />
            Enregistrez votre première vente pour voir votre bénéfice.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {history.slice(0, count).map((e) => {
              const st = TYPE_STYLE[e.type] || TYPE_STYLE.sale;
              const Icon = st.icon;
              return (
                <div key={e.id} className="card" style={{ margin: 0, padding: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ width: 40, height: 40, borderRadius: 12, background: st.bg, color: st.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon size={18} /></div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontWeight: 600, fontSize: '14px' }}>{e.note || SHOP_TYPES[e.type]?.label}</p>
                      <p style={{ fontSize: '12px', color: 'var(--text-light)' }}>{SHOP_TYPES[e.type]?.label} · {new Date(e.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</p>
                    </div>
                    <span className="free-money" style={{ fontWeight: 700, fontSize: '14px', color: st.color, textAlign: 'right', overflowWrap: 'anywhere' }}>
                      {e.type === 'sale' ? '+' : '-'}{m(e.amount)}
                    </span>
                    <button type="button" aria-label="Supprimer" onClick={() => setConfirmId(confirmId === e.id ? null : e.id)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer', padding: 4 }}><Trash2 size={15} /></button>
                  </div>
                  {confirmId === e.id && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', fontSize: '13px', marginTop: '8px' }}>
                      <span>Supprimer cette ligne ?{e.type === 'payout' ? ' (le revenu ajouté au budget reste)' : ''}</span>
                      <button type="button" onClick={() => { removeItem('shop', e.id); setConfirmId(null); }} style={{ background: 'none', border: 'none', color: 'var(--accent-red)', fontWeight: 600, cursor: 'pointer' }}>Oui</button>
                      <button type="button" onClick={() => setConfirmId(null)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}>Non</button>
                    </div>
                  )}
                </div>
              );
            })}
            {history.length > 3 && (
              <button type="button" className="btn-secondary" onClick={() => setCount((c) => (c >= history.length ? 3 : c + 10))}>
                {count >= history.length ? 'Voir moins' : `Voir plus (${history.length - count} de plus)`}
              </button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default Shop;
