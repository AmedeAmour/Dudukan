import React, { useState } from 'react';
import { CalendarClock, Trash2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { goalPlan } from '../insights/plans';

const SUGGESTIONS = ['Rentrée scolaire', 'Loyer', 'Fête de fin d\'année', 'Tabaski', 'Cérémonie', 'Facture d\'électricité'];

const GoalsSection = () => {
  const { goals = [], addItem, updateItem, removeItem, formatCurrency } = useFinance();
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', target: '', dueDate: '' });
  const [inputs, setInputs] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(null);

  const submit = (e) => {
    e.preventDefault();
    const target = parseFloat(form.target);
    if (!form.name.trim() || !(target > 0) || !form.dueDate) return;
    addItem('goals', { name: form.name.trim(), target, dueDate: form.dueDate, saved: 0 });
    setForm({ name: '', target: '', dueDate: '' });
    setShowAdd(false);
  };

  const addSaved = (g) => {
    const val = parseFloat(inputs[g.id]);
    if (!(val > 0)) return;
    updateItem('goals', g.id, x => ({ saved: Math.min(x.target, (x.saved || 0) + val) }));
    setInputs(p => ({ ...p, [g.id]: '' }));
  };

  return (
    <div style={{ marginTop: '32px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <h3 style={{ fontSize: '18px' }}>Grosses dépenses à venir</h3>
        <button className="btn-secondary" style={{ width: 'auto', padding: '6px 14px', fontSize: '13px' }} onClick={() => setShowAdd(!showAdd)}>
          {showAdd ? 'Fermer' : 'Ajouter'}
        </button>
      </div>

      {showAdd && (
        <div className="card">
          <form onSubmit={submit}>
            <div style={{ marginBottom: '8px' }}>
              <label className="label">Pour quoi ?</label>
              <input type="text" placeholder="Ex : Rentrée scolaire" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
              {SUGGESTIONS.map(s => (
                <button type="button" key={s} onClick={() => setForm({ ...form, name: s })}
                  style={{ padding: '6px 10px', borderRadius: '999px', border: '1px solid #E5E7EB', background: form.name === s ? 'var(--navy)' : 'white', color: form.name === s ? 'white' : 'var(--text-main)', fontSize: '12px', cursor: 'pointer' }}>
                  {s}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: '12px', marginBottom: '20px' }}>
              <div style={{ flex: 1 }}>
                <label className="label">Montant prévu</label>
                <input type="number" inputMode="numeric" placeholder="0" value={form.target} onChange={e => setForm({ ...form, target: e.target.value })} required />
              </div>
              <div style={{ flex: 1 }}>
                <label className="label">Pour le</label>
                <input type="date" value={form.dueDate} onChange={e => setForm({ ...form, dueDate: e.target.value })} required />
              </div>
            </div>
            <button type="submit" className="btn-primary">Enregistrer</button>
          </form>
        </div>
      )}

      {goals.length === 0 && !showAdd && (
        <p style={{ color: 'var(--text-light)', fontSize: '14px', lineHeight: '1.5' }}>
          Rentrée, loyer, fêtes, cérémonies : notez-les ici et l'application vous dit combien mettre de côté chaque semaine.
        </p>
      )}

      {goals.map(g => {
        const p = goalPlan(g);
        const pct = Math.round(((g.saved || 0) / g.target) * 100);
        return (
          <div key={g.id} className="card" style={{ background: 'var(--bg-main)', border: '1.5px solid #F3F4F6' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'var(--accent-orange-light)', color: 'var(--accent-orange)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <CalendarClock size={20} />
                </div>
                <div>
                  <p style={{ fontWeight: '600' }}>{g.name}</p>
                  <p style={{ fontSize: '12px', color: 'var(--text-light)' }}>
                    {p.due ? p.due.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}
                  </p>
                </div>
              </div>
              <p className="free-money" style={{ fontWeight: 700, color: 'var(--navy)' }}>{formatCurrency(g.target)}</p>
            </div>

            <div className="progress-bar-container" style={{ marginBottom: '10px' }}>
              <div className="progress-bar-fill" style={{ width: `${pct}%`, background: 'var(--accent-orange)' }} />
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-main)', marginBottom: '12px' }}>
              {p.done
                ? 'Montant atteint.'
                : p.passed
                  ? `Date passée. Il manquait ${formatCurrency(p.rest)}.`
                  : <>Déjà {formatCurrency(g.saved || 0)} sur {formatCurrency(g.target)}. Mettez <strong>{formatCurrency(p.perWeek)} par semaine</strong> pendant {p.weeksLeft} semaine{p.weeksLeft > 1 ? 's' : ''}.</>}
            </p>

            {!p.done && (
              <div style={{ display: 'flex', gap: '8px' }}>
                <input type="number" inputMode="numeric" placeholder="Montant mis de côté" value={inputs[g.id] || ''}
                  onChange={e => setInputs(x => ({ ...x, [g.id]: e.target.value }))}
                  style={{ flex: 1, padding: '8px 12px', fontSize: '14px', height: '38px' }} />
                <button className="btn-secondary" style={{ padding: '0 16px', fontSize: '12px', width: 'auto', height: '38px' }} onClick={() => addSaved(g)}>
                  Ajouter
                </button>
              </div>
            )}

            <div style={{ textAlign: 'right', marginTop: '10px', fontSize: '12px' }}>
              {confirmDelete === g.id ? (
                <span>
                  Supprimer ?{' '}
                  <button onClick={() => { removeItem('goals', g.id); setConfirmDelete(null); }} style={{ background: 'none', border: 'none', color: 'var(--accent-red)', fontWeight: 600, cursor: 'pointer' }}>Oui</button>
                  <button onClick={() => setConfirmDelete(null)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}>Non</button>
                </span>
              ) : (
                <button aria-label="Supprimer" onClick={() => setConfirmDelete(g.id)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}>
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

export default GoalsSection;
