import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Users, UserPlus, Trash2, Copy, LogOut, Pencil } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { useAuth } from '../context/AuthContext';
import {
  FAMILY_CATEGORIES, loadFamily, createFamily, joinFamily, createInvite, leaveFamily,
  addFamilyExpense, deleteFamilyExpense, setFamilyBudget, familyMonth,
} from '../family/familyApi';

// Family category -> personal budget category, when the expense is also counted in the personal budget.
const PERSONAL_CAT = { food: 'food', home: 'housing', transport: 'transport', kids: 'personal', health: 'emergency', other: 'personal' };
const todayInput = () => new Date().toISOString().slice(0, 10);
const catLabel = (id) => FAMILY_CATEGORIES.find((c) => c.id === id)?.label || 'Autre';

const Header = ({ onBack, subtitle }) => (
  <header style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '12px' }}>
    <button type="button" aria-label="Retour" onClick={onBack}
      style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--white)', border: 'none', boxShadow: 'var(--shadow-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--navy)', flexShrink: 0 }}>
      <ArrowLeft size={20} />
    </button>
    <div style={{ flex: 1, minWidth: 0 }}>
      <h1 style={{ fontSize: '24px' }}>Budget familial</h1>
      <p style={{ color: 'var(--text-light)', fontSize: '14px' }}>{subtitle}</p>
    </div>
  </header>
);

// No family yet: create one or join with a code.
const Start = ({ firstName, onCreate, onJoin, busy, error }) => {
  const [mode, setMode] = useState('create');
  const [name, setName] = useState('');
  const [budget, setBudget] = useState('');
  const [code, setCode] = useState('');
  const [me, setMe] = useState(firstName);
  return (
    <>
      <div className="card" style={{ background: 'var(--emerald-light)', border: 'none' }}>
        <p style={{ fontSize: '14px', lineHeight: 1.55, color: 'var(--navy)' }}>
          Un seul budget pour toute la famille. Chacun ajoute ce qu'il dépense depuis son téléphone, et tout le monde voit ce qui reste.
        </p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
        {[['create', 'Créer ma famille'], ['join', 'J’ai un code']].map(([id, label]) => (
          <button key={id} type="button" onClick={() => setMode(id)}
            style={{ padding: '12px 8px', borderRadius: '12px', fontSize: '14px', fontWeight: 600, cursor: 'pointer', border: mode === id ? '1.5px solid var(--emerald)' : '1.5px solid #E5E7EB', background: mode === id ? 'var(--emerald-light)' : 'var(--white)', color: 'var(--navy)' }}>
            {label}
          </button>
        ))}
      </div>
      <form className="card" onSubmit={(e) => { e.preventDefault(); if (mode === 'create') onCreate(name, parseFloat(budget) || 0, me); else onJoin(code, me); }}>
        {mode === 'create' ? (
          <>
            <label style={{ fontSize: '13px', color: 'var(--text-light)' }}>Nom de la famille</label>
            <input type="text" required maxLength={60} placeholder="Famille Koffi" value={name} onChange={(e) => setName(e.target.value)} style={{ margin: '6px 0 12px' }} />
            <label style={{ fontSize: '13px', color: 'var(--text-light)' }}>Budget commun par mois</label>
            <input type="number" inputMode="numeric" required min="1" placeholder="150000" value={budget} onChange={(e) => setBudget(e.target.value)} style={{ margin: '6px 0 12px' }} />
          </>
        ) : (
          <>
            <label style={{ fontSize: '13px', color: 'var(--text-light)' }}>Code reçu (6 caractères)</label>
            <input type="text" required maxLength={6} placeholder="H8K7BB" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} style={{ margin: '6px 0 12px', letterSpacing: '0.2em', textTransform: 'uppercase' }} />
          </>
        )}
        <label style={{ fontSize: '13px', color: 'var(--text-light)' }}>Votre nom dans la famille</label>
        <input type="text" required maxLength={30} placeholder="Papa, Maman, Awa…" value={me} onChange={(e) => setMe(e.target.value)} style={{ margin: '6px 0 14px' }} />
        {error && <p style={{ fontSize: '13px', color: 'var(--accent-red)', marginBottom: '10px' }}>{error}</p>}
        <button type="submit" className="btn-primary" disabled={busy} style={{ background: 'var(--emerald)' }}>
          {busy ? 'Un instant…' : mode === 'create' ? 'Créer le budget familial' : 'Rejoindre la famille'}
        </button>
      </form>
    </>
  );
};

const Family = ({ onBack }) => {
  const { user } = useAuth();
  const finance = useFinance();
  const m = finance.formatCurrency;
  const [data, setData] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [invite, setInvite] = useState('');
  const [count, setCount] = useState(3);
  const [confirm, setConfirm] = useState(null);
  const [editBudget, setEditBudget] = useState(null);
  // Expense form
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('food');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayInput);
  const [alsoMine, setAlsoMine] = useState(true);

  const reload = useCallback(async () => {
    if (!user?.id) return;
    try { setData(await loadFamily(user.id)); setError(''); } catch (e) { setError(e.message); setData((d) => d ?? null); }
  }, [user]);
  useEffect(() => { reload(); }, [reload]);
  // Other members add expenses from their phones: refresh when coming back to the app and every 30 s.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') reload(); };
    document.addEventListener('visibilitychange', onVisible);
    const t = setInterval(reload, 30000);
    return () => { document.removeEventListener('visibilitychange', onVisible); clearInterval(t); };
  }, [reload]);

  const run = async (fn, done) => {
    setBusy(true); setError('');
    try { await fn(); await reload(); if (done) { setNotice(done); setTimeout(() => setNotice(''), 3500); } } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const f = useMemo(() => (data ? familyMonth(data) : null), [data]);
  const firstName = user?.user_metadata?.full_name?.split(' ')[0] || '';
  const nameOf = (uid) => data?.members.find((x) => x.user_id === uid)?.display_name || 'Ancien membre';
  const isOwner = data?.role === 'owner';

  if (data === undefined) return <div className="free-screen" style={{ padding: '24px 20px' }}><Header onBack={onBack} subtitle="Chargement…" /></div>;

  if (!data) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="free-screen" style={{ padding: '24px 20px 110px' }}>
        <Header onBack={onBack} subtitle="Un budget commun pour la famille" />
        <Start firstName={firstName} busy={busy} error={error}
          onCreate={(name, budget, me) => run(() => createFamily(name, budget, me), 'Budget familial créé. Invitez maintenant les autres membres.')}
          onJoin={(code, me) => run(() => joinFamily(code, me), 'Bienvenue dans la famille.')} />
      </motion.div>
    );
  }

  const addExpense = (e) => {
    e.preventDefault();
    const val = parseFloat(amount);
    if (!(val > 0)) return;
    const when = date === todayInput() ? new Date().toISOString() : new Date(`${date}T12:00:00`).toISOString();
    run(async () => {
      await addFamilyExpense(data.family.id, user.id, { amount: val, category, note: note.trim(), date: when });
      if (alsoMine) finance.addExpense({ amount: val, categoryId: PERSONAL_CAT[category], note: note.trim() || `Famille : ${catLabel(category)}`, date: when });
      setAmount(''); setNote(''); setDate(todayInput());
    }, `${m(val)} ajoutés au budget familial.`);
  };

  const shareInvite = async () => {
    await run(async () => {
      const code = await createInvite();
      setInvite(code);
      const text = `Rejoins notre budget familial « ${data.family.name} » sur Dudukan avec le code ${code} (valable 7 jours) : https://dudukan.vercel.app`;
      if (navigator.share) { try { await navigator.share({ text }); } catch { /* closed */ } }
    });
  };

  const over = f.left < 0;
  const history = data.expenses;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="free-screen" style={{ padding: '24px 20px 110px' }}>
      <Header onBack={onBack} subtitle={data.family.name} />

      <div className="card free-hero-card" style={{ background: 'var(--navy)', color: 'white', border: 'none' }}>
        <p style={{ opacity: 0.8, fontSize: '14px', marginBottom: '6px' }}>{over ? 'Budget dépassé de' : 'Il reste pour la famille'}</p>
        <h2 className="free-money free-money-hero" style={{ color: over ? '#FCA5A5' : 'white', fontSize: '30px', marginBottom: '14px', overflowWrap: 'anywhere' }}>{m(Math.abs(f.left))}</h2>
        <div style={{ height: 8, borderRadius: 9999, background: 'rgba(255,255,255,0.15)', overflow: 'hidden', marginBottom: '10px' }}>
          <div style={{ width: `${f.progress}%`, height: '100%', background: over ? 'var(--accent-red)' : 'var(--emerald)', borderRadius: 9999 }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', fontSize: '12px', opacity: 0.85 }}>
          <span className="free-money">Dépensé : {m(f.spent)}</span>
          <span className="free-money" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            Budget : {m(f.budget)}
            {isOwner && <button type="button" aria-label="Modifier le budget" onClick={() => setEditBudget(String(f.budget))} style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer', padding: 0, display: 'flex' }}><Pencil size={12} /></button>}
          </span>
        </div>
        {!over && f.budget > 0 && <p style={{ fontSize: '13px', marginTop: '12px', opacity: 0.9 }}>Soit {m(f.perDay)} par jour pendant {f.daysLeft} jours.</p>}
      </div>

      {editBudget !== null && (
        <form className="card" onSubmit={(e) => { e.preventDefault(); const v = parseFloat(editBudget); if (v >= 0) run(() => setFamilyBudget(data.family.id, v), 'Budget mis à jour.').then(() => setEditBudget(null)); }} style={{ display: 'flex', gap: '8px' }}>
          <input type="number" inputMode="numeric" value={editBudget} onChange={(e) => setEditBudget(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
          <button type="submit" className="btn-primary" disabled={busy} style={{ width: 'auto', padding: '0 16px', background: 'var(--emerald)' }}>OK</button>
          <button type="button" className="btn-secondary" onClick={() => setEditBudget(null)} style={{ width: 'auto', padding: '0 12px' }}>Annuler</button>
        </form>
      )}

      {f.budget > 0 && !over && f.projected > f.budget * 1.05 && (
        <div className="card" style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
          <p style={{ fontSize: '13px', lineHeight: 1.5, color: 'var(--navy)' }}>
            À ce rythme, la famille aura dépensé environ {m(f.projected)} à la fin du mois, soit {m(f.projected - f.budget)} de plus que le budget.
          </p>
        </div>
      )}

      <form className="card" onSubmit={addExpense}>
        <h3 style={{ fontSize: '17px', marginBottom: '12px' }}>Ajouter une dépense</h3>
        <input type="number" inputMode="numeric" placeholder="Montant" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ marginBottom: '10px' }} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
          {FAMILY_CATEGORIES.map((c) => (
            <button key={c.id} type="button" onClick={() => setCategory(c.id)}
              style={{ padding: '7px 12px', borderRadius: 9999, fontSize: '12px', fontWeight: 600, cursor: 'pointer', border: category === c.id ? '1.5px solid var(--emerald)' : '1.5px solid #E5E7EB', background: category === c.id ? 'var(--emerald-light)' : 'var(--white)', color: 'var(--navy)' }}>
              {c.label}
            </button>
          ))}
        </div>
        <input type="text" placeholder="Note (facultatif)" value={note} onChange={(e) => setNote(e.target.value)} style={{ marginBottom: '10px' }} />
        <input type="date" value={date} max={todayInput()} onChange={(e) => setDate(e.target.value || todayInput())} style={{ marginBottom: '10px' }} />
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '13px', color: 'var(--text-main)', marginBottom: '12px', cursor: 'pointer' }}>
          <input type="checkbox" checked={alsoMine} onChange={(e) => setAlsoMine(e.target.checked)} style={{ width: 18, height: 18, marginTop: 1, flexShrink: 0 }} />
          Payé avec mon argent : compter aussi dans mon budget personnel
        </label>
        <button type="submit" className="btn-primary" disabled={busy} style={{ background: 'var(--emerald)' }}>Ajouter</button>
        {notice && <p style={{ fontSize: '13px', color: 'var(--emerald)', fontWeight: 600, marginTop: '10px' }}>{notice}</p>}
        {error && <p style={{ fontSize: '13px', color: 'var(--accent-red)', marginTop: '10px' }}>{error}</p>}
      </form>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Users size={18} color="var(--emerald)" />
            <h3 style={{ fontSize: '17px' }}>Qui a dépensé ce mois-ci</h3>
          </div>
        </div>
        {f.byMember.map((x) => (
          <div key={x.user_id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', padding: '8px 0', borderTop: '1px solid #F3F4F6', fontSize: '14px' }}>
            <span>{x.display_name}{x.user_id === user.id ? ' (moi)' : ''}{x.role === 'owner' ? ' · gère le budget' : ''}</span>
            <span className="free-money" style={{ fontWeight: 600, textAlign: 'right', overflowWrap: 'anywhere' }}>{m(x.spent)}</span>
          </div>
        ))}
        {f.byCategory.length > 0 && (
          <p style={{ fontSize: '12px', color: 'var(--text-light)', marginTop: '8px', lineHeight: 1.5 }}>
            Le plus gros poste : {f.byCategory[0].label} ({m(f.byCategory[0].spent)}).
          </p>
        )}
        <button type="button" className="btn-secondary" disabled={busy} onClick={shareInvite} style={{ marginTop: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
          <UserPlus size={17} /> Inviter un membre
        </button>
        {invite && (
          <div style={{ marginTop: '10px', padding: '12px', borderRadius: '12px', background: 'var(--emerald-light)', textAlign: 'center' }}>
            <p style={{ fontSize: '12px', color: 'var(--text-light)', marginBottom: '4px' }}>Code à donner (valable 7 jours)</p>
            <p style={{ fontSize: '26px', fontWeight: 800, letterSpacing: '0.25em', color: 'var(--navy)' }}>{invite}</p>
            <button type="button" onClick={() => navigator.clipboard?.writeText(invite).then(() => setNotice('Code copié.'))}
              style={{ background: 'none', border: 'none', color: 'var(--emerald)', fontWeight: 600, fontSize: '13px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
              <Copy size={14} /> Copier le code
            </button>
          </div>
        )}
      </div>

      <div style={{ marginTop: '24px' }}>
        <h3 style={{ fontSize: '18px', marginBottom: '14px' }}>Dépenses de la famille</h3>
        {history.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', color: 'var(--text-light)', fontSize: '14px' }}>Aucune dépense pour le moment.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {history.slice(0, count).map((e) => (
              <div key={e.id} className="card" style={{ margin: 0, padding: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ fontWeight: 600, fontSize: '14px' }}>{e.note || catLabel(e.category)}</p>
                    <p style={{ fontSize: '12px', color: 'var(--text-light)' }}>{nameOf(e.user_id)} · {catLabel(e.category)} · {new Date(e.spent_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</p>
                  </div>
                  <span className="free-money" style={{ fontWeight: 700, fontSize: '14px', textAlign: 'right', overflowWrap: 'anywhere' }}>-{m(e.amount)}</span>
                  {(e.user_id === user.id || isOwner) && (
                    <button type="button" aria-label="Supprimer" onClick={() => setConfirm(confirm === e.id ? null : e.id)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer', padding: 4 }}><Trash2 size={15} /></button>
                  )}
                </div>
                {confirm === e.id && (
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', fontSize: '13px', marginTop: '8px' }}>
                    <span>Supprimer cette dépense ?</span>
                    <button type="button" onClick={() => { setConfirm(null); run(() => deleteFamilyExpense(e.id), 'Dépense supprimée.'); }} style={{ background: 'none', border: 'none', color: 'var(--accent-red)', fontWeight: 600, cursor: 'pointer' }}>Oui</button>
                    <button type="button" onClick={() => setConfirm(null)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}>Non</button>
                  </div>
                )}
              </div>
            ))}
            {history.length > 3 && (
              <button type="button" className="btn-secondary" onClick={() => setCount((c) => (c >= history.length ? 3 : c + 10))}>
                {count >= history.length ? 'Voir moins' : `Voir plus (${history.length - count} de plus)`}
              </button>
            )}
          </div>
        )}
      </div>

      <div style={{ textAlign: 'center', marginTop: '28px' }}>
        {confirm === 'leave' ? (
          <p style={{ fontSize: '13px' }}>Quitter « {data.family.name} » ?{' '}
            <button type="button" onClick={() => { setConfirm(null); run(leaveFamily, 'Vous avez quitté la famille.'); }} style={{ background: 'none', border: 'none', color: 'var(--accent-red)', fontWeight: 600, cursor: 'pointer' }}>Oui</button>
            <button type="button" onClick={() => setConfirm(null)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}>Non</button>
          </p>
        ) : (
          <button type="button" onClick={() => setConfirm('leave')} style={{ background: 'none', border: 'none', color: 'var(--text-light)', fontSize: '13px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <LogOut size={14} /> Quitter la famille
          </button>
        )}
      </div>
    </motion.div>
  );
};

export default Family;
