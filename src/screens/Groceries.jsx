import { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ShoppingCart, Plus, Trash2, Check, CheckCircle2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

const iconBtn = {
  width: 40, height: 40, borderRadius: 12, background: 'var(--white)', border: 'none', boxShadow: 'var(--shadow-soft)',
  display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--navy)', flexShrink: 0,
};

const Groceries = ({ onBack }) => {
  const { groceries = [], addItem, updateItem, removeItem, setGroceries, addExpense, balance, formatCurrency: m } = useFinance();
  const [mode, setMode] = useState(() => (groceries.some((g) => g.bought) ? 'market' : 'prep'));
  const [name, setName] = useState('');
  const [est, setEst] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [paidInput, setPaidInput] = useState('');
  const [notice, setNotice] = useState('');
  const nameRef = useRef(null);

  const stats = useMemo(() => {
    const planned = groceries.reduce((a, g) => a + num(g.est), 0);
    const bought = groceries.filter((g) => g.bought);
    const spent = bought.reduce((a, g) => a + num(g.paid), 0);
    const leftPlanned = groceries.filter((g) => !g.bought).reduce((a, g) => a + num(g.est), 0);
    return { planned, spent, leftPlanned, boughtCount: bought.length, total: groceries.length };
  }, [groceries]);

  const sorted = useMemo(
    () => (mode === 'market' ? [...groceries].sort((a, b) => Number(!!a.bought) - Number(!!b.bought)) : groceries),
    [groceries, mode],
  );

  const add = (e) => {
    e.preventDefault();
    const n = name.trim();
    if (!n) return;
    addItem('groceries', { name: n, est: num(est), bought: false, paid: 0 });
    setName(''); setEst('');
    nameRef.current?.focus();
  };

  const startBuy = (g) => {
    if (g.bought) {
      updateItem('groceries', g.id, { bought: false, paid: 0 });
      return;
    }
    setEditingId(g.id);
    setPaidInput(g.est ? String(g.est) : '');
  };

  const confirmBuy = (g) => {
    updateItem('groceries', g.id, { bought: true, paid: num(paidInput) });
    setEditingId(null); setPaidInput('');
  };

  const finish = () => {
    const bought = groceries.filter((g) => g.bought);
    const total = bought.reduce((a, g) => a + num(g.paid), 0);
    if (total > 0) {
      const names = bought.map((g) => g.name).join(', ');
      addExpense({ amount: total, categoryId: 'food', note: `Courses : ${names}`.slice(0, 200) });
    }
    setGroceries(groceries.filter((g) => !g.bought));
    setMode('prep');
    setNotice(total > 0
      ? `Dépense de ${m(total)} enregistrée en Alimentation.${groceries.length > bought.length ? ' Les articles non achetés restent sur la liste.' : ''}`
      : 'Courses terminées.');
    setTimeout(() => setNotice(''), 4000);
  };

  const overBudget = stats.planned > 0 && stats.planned > Math.max(0, balance);
  const isMarket = mode === 'market';

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="free-screen" style={{ padding: '24px 20px 110px' }}>
      <header style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '12px' }}>
        <button type="button" aria-label="Retour" onClick={isMarket ? () => setMode('prep') : onBack} style={iconBtn}>
          <ArrowLeft size={20} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1 style={{ fontSize: '24px' }}>{isMarket ? 'Au marché' : 'Ma liste de courses'}</h1>
          <p style={{ color: 'var(--text-light)', fontSize: '14px' }}>
            {isMarket ? 'Touchez un article quand vous l’achetez' : 'Préparez vos achats avant de sortir'}
          </p>
        </div>
      </header>

      {/* Summary */}
      <div className="card free-hero-card" style={{ background: 'var(--navy)', color: 'white', border: 'none' }}>
        {isMarket ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div style={{ minWidth: 0 }}>
              <p style={{ fontSize: '13px', opacity: 0.75 }}>Dépensé</p>
              <p className="free-money" style={{ fontSize: '26px', fontWeight: 800, overflowWrap: 'anywhere' }}>{m(stats.spent)}</p>
            </div>
            <div style={{ minWidth: 0 }}>
              <p style={{ fontSize: '13px', opacity: 0.75 }}>Reste sur la liste</p>
              <p className="free-money" style={{ fontSize: '26px', fontWeight: 800, overflowWrap: 'anywhere' }}>{m(stats.leftPlanned)}</p>
            </div>
            <p style={{ gridColumn: '1 / -1', fontSize: '13px', opacity: 0.8 }}>
              {stats.boughtCount} / {stats.total} articles achetés
            </p>
          </div>
        ) : (
          <>
            <p style={{ opacity: 0.8, fontSize: '14px', marginBottom: '6px' }}>Total prévu · {stats.total} article{stats.total > 1 ? 's' : ''}</p>
            <h2 className="free-money free-money-hero" style={{ color: 'white', fontSize: '30px', marginBottom: '8px', overflowWrap: 'anywhere' }}>{m(stats.planned)}</h2>
            <p style={{ fontSize: '13px', opacity: 0.85 }}>
              Disponible ce mois : {m(Math.max(0, balance))} {stats.planned > 0 && (overBudget ? '⚠️ la liste dépasse' : '✅')}
            </p>
          </>
        )}
      </div>

      {notice && (
        <div className="card" style={{ background: 'var(--emerald-light)', border: 'none', color: 'var(--emerald)', fontWeight: 600, fontSize: '14px' }}>
          {notice}
        </div>
      )}

      {/* Add form */}
      <form className="card" onSubmit={add} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <input ref={nameRef} type="text" placeholder={isMarket ? 'Article oublié…' : 'Article (ex : riz 5 kg)'} value={name}
          onChange={(e) => setName(e.target.value)} style={{ flex: 2, minWidth: 0, margin: 0 }} />
        <input type="number" inputMode="numeric" placeholder="Prix ~" value={est}
          onChange={(e) => setEst(e.target.value)} style={{ flex: 1, minWidth: 0, margin: 0 }} />
        <button type="submit" aria-label="Ajouter" style={{ ...iconBtn, background: 'var(--emerald)', color: 'white', width: 46, height: 46 }}>
          <Plus size={22} />
        </button>
      </form>

      {/* List */}
      {groceries.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '32px 20px', color: 'var(--text-light)' }}>
          <ShoppingCart size={36} style={{ marginBottom: '10px', opacity: 0.5 }} />
          <p style={{ fontSize: '14px' }}>Votre liste est vide. Ajoutez ce que vous devez acheter, comme sur un papier.</p>
        </div>
      ) : (
        <div className="card" style={{ padding: '6px 0' }}>
          {sorted.map((g) => {
            const editing = editingId === g.id;
            return (
              <div key={g.id} style={{ borderTop: '1px solid #F3F4F6', padding: isMarket ? '14px 16px' : '10px 16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  {isMarket && (
                    <button type="button" aria-label={g.bought ? 'Annuler l’achat' : 'Marquer acheté'} onClick={() => startBuy(g)}
                      style={{ width: 34, height: 34, borderRadius: '50%', flexShrink: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        border: g.bought ? 'none' : '2px solid #D1D5DB', background: g.bought ? 'var(--emerald)' : 'var(--white)', color: 'white' }}>
                      {g.bought && <Check size={20} />}
                    </button>
                  )}
                  <div onClick={isMarket ? () => startBuy(g) : undefined} style={{ flex: 1, minWidth: 0, cursor: isMarket ? 'pointer' : 'default' }}>
                    <p style={{ fontWeight: 600, fontSize: isMarket ? '17px' : '15px', color: 'var(--navy)', overflowWrap: 'anywhere',
                      textDecoration: g.bought ? 'line-through' : 'none', opacity: g.bought ? 0.55 : 1 }}>{g.name}</p>
                    <p style={{ fontSize: '12px', color: 'var(--text-light)' }}>
                      {g.bought ? `Payé ${m(num(g.paid))}` : g.est ? `~ ${m(num(g.est))}` : 'Prix non estimé'}
                    </p>
                  </div>
                  {!isMarket && (
                    <button type="button" aria-label="Supprimer" onClick={() => removeItem('groceries', g.id)}
                      style={{ background: 'none', border: 'none', color: '#9CA3AF', cursor: 'pointer', padding: 6 }}>
                      <Trash2 size={18} />
                    </button>
                  )}
                </div>
                {editing && (
                  <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                    <input type="number" inputMode="numeric" autoFocus placeholder="Prix payé" value={paidInput}
                      onChange={(e) => setPaidInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') confirmBuy(g); }}
                      style={{ flex: 1, minWidth: 0, margin: 0, fontSize: '18px', fontWeight: 700 }} />
                    <button type="button" className="btn-primary" onClick={() => confirmBuy(g)} style={{ width: 'auto', padding: '0 18px', margin: 0, background: 'var(--emerald)' }}>
                      Acheté
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {groceries.length > 0 && (isMarket ? (
        <button type="button" className="btn-primary" onClick={finish} disabled={stats.boughtCount === 0}
          style={{ background: 'var(--emerald)', opacity: stats.boughtCount === 0 ? 0.5 : 1 }}>
          <CheckCircle2 size={20} /> Terminer les courses{stats.spent > 0 ? ` · ${m(stats.spent)}` : ''}
        </button>
      ) : (
        <button type="button" className="btn-primary" onClick={() => setMode('market')} style={{ background: 'var(--emerald)' }}>
          <ShoppingCart size={20} /> Je suis au marché
        </button>
      ))}
    </motion.div>
  );
};

export default Groceries;
