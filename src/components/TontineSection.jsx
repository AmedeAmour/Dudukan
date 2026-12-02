import React, { useState } from 'react';
import { Users, Trash2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';

import { localKey, tontineStatus, tontineDueDate } from '../insights/plans';

const fmtDate = (d) => d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

const TontineSection = () => {
  const { tontines = [], addItem, updateItem, removeItem, formatCurrency } = useFinance();
  const [showAdd, setShowAdd] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [form, setForm] = useState({ name: '', amount: '', frequency: 'monthly', members: '', myTurn: '', startDate: localKey(new Date()) });

  const submit = (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    const members = parseInt(form.members, 10);
    const myTurn = parseInt(form.myTurn, 10);
    if (!form.name.trim() || !(amount > 0) || !(members >= 2) || !(myTurn >= 1 && myTurn <= members)) return;
    // A tontine already running when added: past contributions are assumed paid.
    const draft = { frequency: form.frequency, startDate: form.startDate };
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const payments = [];
    for (let i = 0; i < members && tontineDueDate(draft, i) < today; i += 1) payments.push(i);
    const turnPassed = tontineDueDate(draft, myTurn - 1) < today;
    addItem('tontines', { name: form.name.trim(), amount, frequency: form.frequency, members, myTurn, startDate: form.startDate, payments, received: turnPassed });
    setForm({ name: '', amount: '', frequency: 'monthly', members: '', myTurn: '', startDate: localKey(new Date()) });
    setShowAdd(false);
  };

  return (
    <div style={{ marginTop: '32px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <h3 style={{ fontSize: '18px' }}>Mes tontines</h3>
        <button className="btn-secondary" style={{ width: 'auto', padding: '6px 14px', fontSize: '13px' }} onClick={() => setShowAdd(!showAdd)}>
          {showAdd ? 'Fermer' : 'Ajouter'}
        </button>
      </div>

      {showAdd && (
        <div className="card">
          <form onSubmit={submit}>
            <div style={{ marginBottom: '12px' }}>
              <label className="label">Nom de la tontine</label>
              <input type="text" placeholder="Ex : Tontine des collègues" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div style={{ display: 'flex', gap: '12px', marginBottom: '12px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">Cotisation</label>
                <input type="number" inputMode="numeric" placeholder="0" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} required />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">Rythme</label>
                <select value={form.frequency} onChange={e => setForm({ ...form, frequency: e.target.value })}>
                  <option value="monthly">Chaque mois</option>
                  <option value="weekly">Chaque semaine</option>
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '12px', marginBottom: '12px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">Nombre de membres</label>
                <input type="number" inputMode="numeric" min="2" placeholder="Ex : 10" value={form.members} onChange={e => setForm({ ...form, members: e.target.value })} required />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">Mon tour (n°)</label>
                <input type="number" inputMode="numeric" min="1" placeholder="Ex : 4" value={form.myTurn} onChange={e => setForm({ ...form, myTurn: e.target.value })} required />
              </div>
            </div>
            <div style={{ marginBottom: '20px' }}>
              <label className="label">Date de la 1re cotisation</label>
              <input type="date" value={form.startDate} onChange={e => setForm({ ...form, startDate: e.target.value })} required />
              <p style={{ fontSize: '12px', color: 'var(--text-light)', marginTop: '6px' }}>Si la tontine a déjà commencé, les cotisations passées sont comptées comme payées.</p>
            </div>
            <button type="submit" className="btn-primary">Enregistrer</button>
          </form>
        </div>
      )}

      {tontines.length === 0 && !showAdd && (
        <p style={{ color: 'var(--text-light)', fontSize: '14px', lineHeight: '1.5' }}>
          Suivez vos cotisations, la date de votre tour et recevez un rappel la veille de chaque cotisation.
        </p>
      )}

      {tontines.map(t => {
        const s = tontineStatus(t);
        return (
          <div key={t.id} className="card" style={{ background: 'var(--bg-main)', border: '1.5px solid #F3F4F6' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'var(--accent-blue-light)', color: 'var(--accent-blue)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Users size={20} />
                </div>
                <div>
                  <p style={{ fontWeight: '600' }}>{t.name}</p>
                  <p style={{ fontSize: '12px', color: 'var(--text-light)' }}>
                    {formatCurrency(t.amount)} {t.frequency === 'weekly' ? 'par semaine' : 'par mois'} · {s.total} membres
                  </p>
                </div>
              </div>
              <p style={{ fontSize: '12px', color: 'var(--text-light)' }}>{s.paidCount}/{s.total}</p>
            </div>

            <div className="progress-bar-container" style={{ marginBottom: '12px' }}>
              <div className="progress-bar-fill" style={{ width: `${Math.round((s.paidCount / s.total) * 100)}%`, background: 'var(--accent-blue)' }} />
            </div>

            {s.finished ? (
              <p style={{ fontSize: '13px', color: 'var(--emerald)', fontWeight: 600 }}>Toutes les cotisations sont payées.</p>
            ) : (
              <p style={{ fontSize: '13px', color: s.late ? 'var(--accent-red)' : 'var(--text-main)', marginBottom: '6px' }}>
                {s.late ? 'Cotisation en retard : ' : 'Prochaine cotisation : '}
                <strong>{fmtDate(s.nextDate)}</strong>
              </p>
            )}
            <p style={{ fontSize: '13px', color: 'var(--text-main)', marginBottom: '12px' }}>
              {t.received
                ? `Vous avez reçu votre tour (${formatCurrency(s.pot)}).`
                : <>Votre tour : <strong>{fmtDate(s.turnDate)}</strong>, vous recevrez {formatCurrency(s.pot)}.</>}
            </p>

            <div style={{ display: 'flex', gap: '8px' }}>
              {!s.finished && (
                <button className="btn-primary" style={{ padding: '8px', fontSize: '12px', height: '38px' }}
                  onClick={() => updateItem('tontines', t.id, x => ({ payments: [...new Set([...(x.payments || []), s.next])] }))}>
                  J'ai cotisé
                </button>
              )}
              <button className="btn-secondary" style={{ padding: '8px', fontSize: '12px', height: '38px' }}
                onClick={() => updateItem('tontines', t.id, x => ({ received: !x.received }))}>
                {t.received ? 'Annuler « tour reçu »' : "J'ai reçu mon tour"}
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '10px', fontSize: '12px' }}>
              {(t.payments || []).length > 0 ? (
                <button onClick={() => updateItem('tontines', t.id, x => ({ payments: (x.payments || []).slice(0, -1) }))} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer', padding: 0 }}>
                  Annuler la dernière cotisation
                </button>
              ) : <span />}
              {confirmDelete === t.id ? (
                <span>
                  Supprimer ?{' '}
                  <button onClick={() => { removeItem('tontines', t.id); setConfirmDelete(null); }} style={{ background: 'none', border: 'none', color: 'var(--accent-red)', fontWeight: 600, cursor: 'pointer' }}>Oui</button>
                  <button onClick={() => setConfirmDelete(null)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}>Non</button>
                </span>
              ) : (
                <button aria-label="Supprimer la tontine" onClick={() => setConfirmDelete(t.id)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}>
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default TontineSection;
