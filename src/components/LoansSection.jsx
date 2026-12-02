import React, { useState } from 'react';
import { User, Calendar, MessageCircle, Trash2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

// "Qui me doit": money lent to relatives or colleagues. This is a memo list:
// it does not change the monthly balance.
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const waLink = (phone, text) => {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
};

const LoansSection = ({ showAdd, onCloseAdd }) => {
  const { loans = [], addItem, updateItem, removeItem, formatCurrency, currency } = useFinance();
  const [form, setForm] = useState({ person: '', phone: '', amount: '', date: todayKey(), dueDate: '' });
  const [payInputs, setPayInputs] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(null);

  const open = loans.filter(l => (l.amount - (l.repaid || 0)) > 0);
  const closed = loans.filter(l => (l.amount - (l.repaid || 0)) <= 0);
  const totalOwed = open.reduce((acc, l) => acc + l.amount - (l.repaid || 0), 0);

  const submit = (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!form.person.trim() || !(amount > 0)) return;
    addItem('loans', { person: form.person.trim(), phone: form.phone.trim(), amount, repaid: 0, date: form.date || todayKey(), dueDate: form.dueDate });
    setForm({ person: '', phone: '', amount: '', date: todayKey(), dueDate: '' });
    onCloseAdd();
  };

  const repay = (loan, value) => {
    const val = parseFloat(value);
    if (!(val > 0)) return;
    updateItem('loans', loan.id, (l) => ({ repaid: Math.min(l.amount, (l.repaid || 0) + val) }));
    setPayInputs(p => ({ ...p, [loan.id]: '' }));
  };

  const remind = (loan) => {
    const rest = loan.amount - (loan.repaid || 0);
    const when = loan.date ? new Date(loan.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : '';
    const text = `Bonjour ${loan.person}, j'espère que tu vas bien. Je me permets de te rappeler les ${formatCurrency(rest)} que je t'ai prêtés${when ? ` le ${when}` : ''}. Dis-moi quand tu pourras me les rendre. Merci beaucoup.`;
    window.open(waLink(loan.phone, text), '_blank', 'noopener');
  };

  return (
    <>
      <div className="card free-hero-card" style={{ background: 'var(--emerald)', color: 'white', border: 'none' }}>
        <p style={{ opacity: 0.9, fontSize: '14px' }}>On me doit</p>
        <h2 className="free-money free-money-hero" style={{ color: 'white', fontSize: '28px' }}>{formatCurrency(totalOwed)}</h2>
        <p style={{ opacity: 0.85, fontSize: '12px', marginTop: '4px' }}>Simple pense-bête : ne modifie pas votre solde du mois.</p>
      </div>

      {showAdd && (
        <div className="card">
          <h3 style={{ marginBottom: '16px' }}>J'ai prêté de l'argent</h3>
          <form onSubmit={submit}>
            <div style={{ marginBottom: '12px' }}>
              <label className="label">À qui ?</label>
              <input type="text" placeholder="Ex : Koffi, ma cousine…" value={form.person} onChange={e => setForm({ ...form, person: e.target.value })} required />
            </div>
            <div style={{ marginBottom: '12px' }}>
              <label className="label">Son numéro WhatsApp (facultatif)</label>
              <input type="tel" placeholder="Ex : 229 97 00 00 00" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div style={{ marginBottom: '12px' }}>
              <label className="label">Montant ({currency.code})</label>
              <input type="number" inputMode="numeric" placeholder="0" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} required />
            </div>
            <div style={{ display: 'flex', gap: '12px', marginBottom: '20px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">Prêté le</label>
                <input type="date" max={todayKey()} value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">À rendre le</label>
                <input type="date" value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button type="button" className="btn-secondary" onClick={onCloseAdd}>Annuler</button>
              <button type="submit" className="btn-primary">Enregistrer</button>
            </div>
          </form>
        </div>
      )}

      <div style={{ marginTop: '24px' }}>
        <h3 style={{ fontSize: '18px', marginBottom: '16px' }}>Argent prêté</h3>
        {loans.length === 0 && (
          <p style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-light)', fontSize: '14px' }}>
            Notez ici l'argent prêté à vos proches pour ne plus l'oublier.
          </p>
        )}
        {[...open, ...closed].map(loan => {
          const rest = loan.amount - (loan.repaid || 0);
          const late = rest > 0 && loan.dueDate && loan.dueDate < todayKey();
          const progress = Math.round(((loan.repaid || 0) / loan.amount) * 100);
          return (
            <div key={loan.id} className="card" style={{ opacity: rest <= 0 ? 0.6 : 1 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: rest > 0 ? '16px' : 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'var(--emerald-light, #ECFDF5)', color: 'var(--emerald)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <User size={20} />
                  </div>
                  <div>
                    <p style={{ fontWeight: '600' }}>{loan.person}</p>
                    <p style={{ fontSize: '12px', color: late ? 'var(--accent-red)' : 'var(--text-light)', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Calendar size={12} />
                      {loan.dueDate ? `À rendre le ${new Date(loan.dueDate).toLocaleDateString('fr-FR')}` : `Prêté le ${new Date(loan.date).toLocaleDateString('fr-FR')}`}
                      {late && <span style={{ fontWeight: 'bold' }}>(en retard)</span>}
                    </p>
                  </div>
                </div>
                {rest <= 0
                  ? <span className="badge badge-emerald">Rendu</span>
                  : <p className="free-money" style={{ fontWeight: '700', color: 'var(--emerald)' }}>{formatCurrency(rest)}</p>}
              </div>

              {rest > 0 && (
                <>
                  <div className="progress-bar-container" style={{ marginBottom: '16px' }}>
                    <div className="progress-bar-fill" style={{ width: `${progress}%`, background: 'var(--emerald)' }} />
                  </div>
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                    <input
                      type="number" inputMode="numeric" placeholder="Montant rendu"
                      value={payInputs[loan.id] || ''}
                      onChange={e => setPayInputs(p => ({ ...p, [loan.id]: e.target.value }))}
                      style={{ flex: 1, padding: '8px 12px', fontSize: '14px', height: '38px' }}
                    />
                    <button className="btn-secondary" style={{ padding: '0 16px', fontSize: '12px', width: 'auto', height: '38px' }} onClick={() => repay(loan, payInputs[loan.id])}>
                      Rendu
                    </button>
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button className="btn-primary" style={{ padding: '8px', fontSize: '12px', height: '38px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }} onClick={() => remind(loan)}>
                      <MessageCircle size={14} /> Rappeler sur WhatsApp
                    </button>
                    <button className="btn-secondary" style={{ padding: '8px', fontSize: '12px', height: '38px' }} onClick={() => repay(loan, rest)}>
                      Tout rendu
                    </button>
                  </div>
                </>
              )}

              <div style={{ textAlign: 'right', marginTop: '10px' }}>
                {confirmDelete === loan.id ? (
                  <span style={{ fontSize: '12px' }}>
                    Supprimer ?{' '}
                    <button onClick={() => { removeItem('loans', loan.id); setConfirmDelete(null); }} style={{ background: 'none', border: 'none', color: 'var(--accent-red)', fontWeight: 600, cursor: 'pointer' }}>Oui</button>
                    <button onClick={() => setConfirmDelete(null)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}>Non</button>
                  </span>
                ) : (
                  <button aria-label="Supprimer" onClick={() => setConfirmDelete(loan.id)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}>
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
};

export default LoansSection;
