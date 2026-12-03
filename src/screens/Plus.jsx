import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus as PlusIcon, Trash2, CheckCircle2, Circle, ChevronDown, ChevronUp, ArrowLeft, Repeat, Pencil, Send, LayoutDashboard, Briefcase, Wallet, MessageCircle, X, TrendingUp, AlertTriangle, Award, Home, Sun, Moon, FileDown, Activity, Zap, Calendar, Info, PiggyBank } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { supabase } from '../supabaseClient';
import { useAndroidPaymentsAllowed } from '../platform';
import { useAuth } from '../context/AuthContext';
import { analyze, briefing, answer, interpret, planScore, dashboardInsights, QUESTIONS } from '../plus/coach';
import { fundingPlan, fundingHistory, monthNeed } from '../plus/funding';
import { loadPlusData, createProject, takeFromProject, deleteProject, updateProject, fundProjects, realizeProject } from '../plus/projectsApi';

const TONE = {
  good: 'var(--emerald)', yes: 'var(--emerald)', warn: 'var(--accent-orange)', careful: 'var(--accent-orange)',
  danger: 'var(--accent-red)', no: 'var(--accent-red)', info: 'var(--accent-blue)',
};
const VERDICT = { yes: 'Oui', careful: 'Possible, mais prudence', no: 'Pas ce mois-ci' };
const PRIORITIES = [{ v: 1, label: 'Urgent' }, { v: 3, label: 'Important' }, { v: 5, label: 'Peut attendre' }];
const fmtDate = (d, long = true) => new Date(d).toLocaleDateString('fr-FR', long ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' });

const Segmented = ({ value, onChange, items }) => (
  <div style={{ display: 'flex', background: 'var(--white)', borderRadius: '14px', padding: '4px', boxShadow: 'var(--shadow-soft)', marginBottom: '20px' }}>
    {items.map((t) => (
      <button key={t.id} type="button" onClick={() => onChange(t.id)}
        style={{ flex: 1, padding: '10px 6px', borderRadius: '10px', border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: '14px',
          background: value === t.id ? 'var(--surface-strong)' : 'transparent', color: value === t.id ? 'white' : 'var(--text-light)' }}>
        {t.label}
      </button>
    ))}
  </div>
);

const Choice = ({ options, value, onChange }) => (
  <div style={{ display: 'flex', gap: '6px' }}>
    {options.map((o) => (
      <button type="button" key={o.v} onClick={() => onChange(o.v)}
        style={{ flex: 1, padding: '8px', borderRadius: '10px', border: '1px solid var(--line)', fontSize: '13px', cursor: 'pointer',
          background: value === o.v ? 'var(--surface-strong)' : 'var(--white)', color: value === o.v ? 'white' : 'var(--text-main)' }}>{o.label}</button>
    ))}
  </div>
);

// ------------------------------------------------------------------ coach

// Reveals the answer line by line after a short pause, like someone replying.
const Answer = ({ result, formatCurrency, onApplyPlan, applying }) => {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const timers = [setTimeout(() => setShown(1), 650)];
    result.lines.forEach((_, i) => { if (i > 0) timers.push(setTimeout(() => setShown(i + 1), 650 + i * 380)); });
    return () => timers.forEach(clearTimeout);
  }, [result]);
  const color = TONE[result.verdict] || TONE.info;
  return (
    <div className="card" style={{ background: 'var(--white)', marginTop: '10px', marginBottom: 0 }}>
      {shown === 0 ? (
        <div style={{ display: 'flex', gap: '6px', padding: '6px 0' }} aria-label="Le coach réfléchit">
          {[0, 1, 2].map((i) => (
            <motion.span key={i} animate={{ opacity: [0.2, 1, 0.2] }} transition={{ duration: 1, repeat: Infinity, delay: i * 0.2 }}
              style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--plus)' }} />
          ))}
        </div>
      ) : (
        <>
          {result.decision && VERDICT[result.verdict] && <p style={{ fontWeight: 700, color, marginBottom: '8px', fontSize: '15px' }}>{VERDICT[result.verdict]}</p>}
          {result.lines.slice(0, shown).map((l, i) => (
            <motion.p key={i} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
              style={{ fontSize: '14px', lineHeight: 1.55, color: 'var(--text-main)', marginBottom: '6px' }}>{l}</motion.p>
          ))}
          {result.plan && shown >= result.lines.length && result.plan.lines.length > 0 && (
            <button className="btn-primary" disabled={applying} onClick={() => onApplyPlan(result.plan)}
              style={{ marginTop: '10px', background: 'var(--plus)' }}>
              {applying ? 'Financement…' : `Financer maintenant (${formatCurrency(result.plan.total)})`}
            </button>
          )}
        </>
      )}
    </div>
  );
};

// The daily analysis card (home of Plus).
const SCORE_COLOR = { good: 'var(--plus)', warn: 'var(--accent-orange)', danger: 'var(--accent-red)' };

const BriefingCard = ({ facts, onAction, score }) => {
  const b = useMemo(() => briefing(facts), [facts]);
  return (
    <div className="card free-hero-card" style={{ background: 'var(--surface-strong)', color: 'white', border: 'none', position: 'relative', overflow: 'hidden' }}>
      <div style={{ position: 'relative', zIndex: 1 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '4px' }}>
            <span style={{ width: 10, height: 10, borderRadius: '50%', background: TONE[b.mood] }} />
            <span style={{ fontSize: '12px', opacity: 0.8 }}>Analyse du jour</span>
          </div>
          {score && (
            <div className="free-health-score" style={{ textAlign: 'center', flexShrink: 0 }}>
              <div style={{ width: 50, height: 50, borderRadius: '50%', border: `3px solid ${SCORE_COLOR[score.level]}`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto' }}>
                <span style={{ fontSize: '16px', fontWeight: 'bold', color: SCORE_COLOR[score.level] }}>{score.score}</span>
              </div>
              <p style={{ fontSize: '10px', opacity: 0.7, marginTop: '4px' }}>Score du plan</p>
            </div>
          )}
        </div>
        <h2 style={{ color: 'white', fontSize: '19px', lineHeight: 1.4, marginBottom: '14px' }}>{b.headline}</h2>
        {b.lines.map((l, i) => (
          <p key={i} style={{ fontSize: '14px', lineHeight: 1.55, opacity: 0.92, marginBottom: '8px' }}>{l}</p>
        ))}
        {b.actions.length > 0 && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px' }}>
            {b.actions.map((a) => (
              <button key={a.label} onClick={() => onAction(a)}
                style={{ background: 'var(--plus)', color: 'white', border: 'none', borderRadius: '10px', padding: '9px 14px', fontWeight: 600, fontSize: '13px', cursor: 'pointer' }}>
                {a.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div style={{ position: 'absolute', right: '-20px', bottom: '-20px', width: '120px', height: '120px', background: 'rgba(255,255,255,0.05)', borderRadius: '50%' }} />
    </div>
  );
};

const CoachView = ({ facts, onApplyPlan, applying }) => {
  const [question, setQuestion] = useState(null);
  const [inputs, setInputs] = useState({ amount: '', months: '' });
  const [result, setResult] = useState(null);
  const [free, setFree] = useState('');
  const [freeAnswer, setFreeAnswer] = useState(null);

  const ask = useCallback((id, opts) => { setQuestion(id); setFreeAnswer(null); setResult(answer(id, facts, opts)); }, [facts]);

  useEffect(() => {
    const onAsk = (e) => ask(e.detail);
    window.addEventListener('plus-ask', onAsk);
    return () => window.removeEventListener('plus-ask', onAsk);
  }, [ask]);

  const submitFree = (e) => {
    e.preventDefault();
    if (!free.trim()) return;
    const r = interpret(free, facts);
    setQuestion(null);
    setFreeAnswer({ text: free.trim(), result: r.result });
    setFree('');
  };

  return (
    <>
      <h3 style={{ fontSize: '18px', margin: '0 0 12px' }}>Posez votre question</h3>
      <form onSubmit={submitFree} style={{ display: 'flex', gap: '8px', marginBottom: '6px' }}>
        <input type="text" value={free} onChange={(e) => setFree(e.target.value)} style={{ flex: 1 }}
          placeholder="Ex : puis-je acheter un téléphone à 80 000 ?" />
        <button type="submit" className="btn-primary" aria-label="Envoyer la question" style={{ width: 'auto', padding: '0 16px', background: 'var(--plus)' }}><Send size={16} /></button>
      </form>
      {freeAnswer && (
        <div style={{ marginBottom: '8px' }}>
          <p style={{ fontSize: '13px', color: 'var(--text-light)', marginTop: '10px' }}>Vous : « {freeAnswer.text} »</p>
          <Answer result={freeAnswer.result} formatCurrency={facts.formatCurrency} onApplyPlan={onApplyPlan} applying={applying} />
        </div>
      )}

      <p style={{ fontSize: '13px', color: 'var(--text-light)', margin: '18px 0 10px' }}>Ou choisissez une question</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {QUESTIONS.map((q) => (
          <div key={q.id}>
            <button onClick={() => (q.needsAmount ? (setQuestion(q.id), setResult(null), setFreeAnswer(null)) : ask(q.id))}
              className="card"
              style={{ width: '100%', margin: 0, textAlign: 'left', cursor: 'pointer', background: question === q.id ? 'var(--plus-light)' : 'var(--bg-main)',
                border: `1.5px solid ${question === q.id ? 'var(--plus)' : 'var(--line)'}`, fontSize: '14px', fontWeight: 600, color: 'var(--navy)', padding: '14px 16px' }}>
              {q.label}
            </button>
            {question === q.id && q.needsAmount && (
              <form onSubmit={(e) => { e.preventDefault(); ask(q.id, { amount: parseFloat(inputs.amount), months: parseFloat(inputs.months) }); }}
                style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                <input type="number" inputMode="numeric" placeholder={q.needsMonths ? 'Prix' : 'Montant de la dépense'} value={inputs.amount}
                  onChange={(e) => setInputs({ ...inputs, amount: e.target.value })} style={{ flex: 1, minWidth: 0 }} autoFocus />
                {q.needsMonths && (
                  <input type="number" inputMode="numeric" placeholder="Dans (mois)" value={inputs.months}
                    onChange={(e) => setInputs({ ...inputs, months: e.target.value })} style={{ flex: 1, minWidth: 0 }} />
                )}
                <button type="submit" className="btn-primary" style={{ width: 'auto', padding: '0 16px', background: 'var(--plus)' }}>Demander</button>
              </form>
            )}
            {question === q.id && result && <Answer result={result} formatCurrency={facts.formatCurrency} onApplyPlan={onApplyPlan} applying={applying} />}
          </div>
        ))}
      </div>
    </>
  );
};

// ------------------------------------------------------------------ funding

const FundingCard = ({ facts, transactions, busy, onFund }) => {
  const m = facts.formatCurrency;
  const [mode, setMode] = useState('month');
  const [manual, setManual] = useState({});
  const open = facts.projects.filter((p) => !p.done);
  const plan = useMemo(() => (mode === 'manual' ? null : fundingPlan(facts.projects, transactions, facts.unassigned, mode, facts.today)),
    [mode, facts, transactions]);
  const manualLines = open.map((p) => ({ project: p, amount: Math.min(parseFloat(manual[p.id]) || 0, p.raw.is_recurring ? Infinity : p.rest) })).filter((l) => l.amount > 0);
  const manualTotal = manualLines.reduce((a, l) => a + l.amount, 0);
  const tooMuch = manualTotal > facts.unassigned;

  if (!open.length) return null;
  return (
    <div className="card">
      <h3 style={{ fontSize: '17px', marginBottom: '4px' }}>Financer mes projets</h3>
      <p style={{ fontSize: '13px', color: 'var(--text-light)', marginBottom: '14px', lineHeight: 1.5 }}>
        Disponible : <strong style={{ color: 'var(--navy)' }}>{m(facts.unassigned)}</strong>.{' '}
        {facts.fundMonth.totalNeed > 0
          ? <>Ce mois-ci, vos projets ont besoin de <strong style={{ color: 'var(--navy)' }}>{m(facts.fundMonth.totalNeed)}</strong> pour rester dans les temps.</>
          : 'Vos projets sont à jour pour ce mois-ci.'}
      </p>
      <Choice value={mode} onChange={setMode} options={[{ v: 'month', label: 'Ce mois-ci' }, { v: 'all', label: 'Tout répartir' }, { v: 'manual', label: 'Moi-même' }]} />
      <p style={{ fontSize: '12px', color: 'var(--text-light)', margin: '10px 0 12px', lineHeight: 1.5 }}>
        {mode === 'month' && 'Chaque projet reçoit seulement ce qu’il lui faut ce mois-ci. Le reste de votre épargne reste libre.'}
        {mode === 'all' && 'Les besoins du mois d’abord, puis tout le disponible est partagé selon l’urgence, sans jamais dépasser ce qui manque à chaque projet.'}
        {mode === 'manual' && 'Indiquez vous-même combien mettre sur chaque projet.'}
      </p>

      {mode !== 'manual' ? (
        facts.unassigned <= 0 ? (
          <p style={{ fontSize: '14px', color: 'var(--text-main)', lineHeight: 1.5 }}>Aucune épargne disponible. Mettez de l’argent de côté dans Épargne, puis revenez ici.</p>
        ) : plan.lines.length === 0 ? (
          <p style={{ fontSize: '14px', color: 'var(--text-main)', lineHeight: 1.5 }}>Vos projets sont à jour pour ce mois-ci. Choisissez « Tout répartir » pour avancer plus vite.</p>
        ) : (
          <>
            {plan.lines.map((l) => (
              <div key={l.project.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '14px', padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
                <span style={{ color: 'var(--text-main)' }}>
                  {l.project.name}
                  <span style={{ display: 'block', fontSize: '12px', color: 'var(--text-light)' }}>
                    {l.project.raw.is_recurring ? 'Dépense de chaque mois' : l.completes ? 'Terminé avec ce versement' : l.project.late || l.project.passed ? 'En retard, prioritaire' : l.project.label}
                  </span>
                </span>
                <strong className="free-money" style={{ color: 'var(--navy)', whiteSpace: 'nowrap' }}>{m(l.amount)}</strong>
              </div>
            ))}
            {plan.shortfall > 0 && mode === 'month' && (
              <p style={{ fontSize: '12px', color: 'var(--accent-orange)', marginTop: '10px' }}>Il manque {m(plan.shortfall)} pour couvrir tout le mois : les projets les plus urgents passent d’abord.</p>
            )}
            <button className="btn-primary" disabled={busy} style={{ marginTop: '14px', background: 'var(--plus)' }}
              onClick={() => onFund(plan.lines, 'auto')}>
              {busy ? 'Financement…' : `Financer ${m(plan.total)}`}
            </button>
            {plan.left > 0 && <p style={{ fontSize: '12px', color: 'var(--text-light)', marginTop: '8px', textAlign: 'center' }}>Restera libre : {m(plan.left)}</p>}
          </>
        )
      ) : (
        <>
          {open.map((p) => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
              <span style={{ flex: 1, fontSize: '14px' }}>
                {p.name}
                <span style={{ display: 'block', fontSize: '12px', color: 'var(--text-light)' }}>
                  {p.raw.is_recurring ? `Ce mois-ci : ${m(monthNeed(p, transactions, facts.today))}` : `Il manque ${m(p.rest)}`}
                </span>
              </span>
              <input type="number" inputMode="numeric" placeholder="0" value={manual[p.id] || ''}
                onChange={(e) => setManual({ ...manual, [p.id]: e.target.value })} style={{ width: '120px', height: '40px' }} />
            </div>
          ))}
          <p style={{ fontSize: '13px', marginTop: '6px', color: tooMuch ? 'var(--accent-red)' : 'var(--text-light)' }}>
            Total : {m(manualTotal)}{tooMuch ? ` , plus que le disponible (${m(facts.unassigned)}).` : ''}
          </p>
          <button className="btn-primary" disabled={busy || !manualTotal || tooMuch} style={{ marginTop: '12px', background: 'var(--plus)' }}
            onClick={() => { onFund(manualLines, 'manual'); setManual({}); }}>
            {busy ? 'Financement…' : 'Valider'}
          </button>
        </>
      )}
    </div>
  );
};

const History = ({ transactions, formatCurrency }) => {
  const [open, setOpen] = useState(false);
  const ops = useMemo(() => fundingHistory(transactions), [transactions]);
  if (!ops.length) return null;
  return (
    <div className="card">
      <button onClick={() => setOpen(!open)} style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
        <h3 style={{ fontSize: '17px' }}>Historique des financements</h3>
        {open ? <ChevronUp size={18} color="var(--text-light)" /> : <ChevronDown size={18} color="var(--text-light)" />}
      </button>
      {open && ops.slice(0, 20).map((o) => (
        <div key={o.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px' }}>
            <span style={{ fontWeight: 600, color: 'var(--navy)' }}>
              {o.type === 'withdrawal' ? 'Retrait' : o.mode === 'auto' ? 'Financement automatique' : 'Financement manuel'}
            </span>
            <span className="free-money" style={{ fontWeight: 700, color: o.type === 'withdrawal' ? 'var(--accent-red)' : 'var(--emerald)' }}>
              {o.type === 'withdrawal' ? '-' : '+'}{formatCurrency(o.total)}
            </span>
          </div>
          <p style={{ fontSize: '12px', color: 'var(--text-light)', marginTop: '2px' }}>
            {fmtDate(o.date, false)} · {o.items.map((t) => `${t.projectName || 'Projet'} (${formatCurrency(t.amount)})`).join(', ')}
          </p>
        </div>
      ))}
    </div>
  );
};

// ------------------------------------------------------------------ projects

const ProjectForm = ({ initial, onSave, onCancel, busy, isEdit }) => {
  const raw = initial?.raw;
  const [form, setForm] = useState({
    name: raw?.name || '', target: raw ? String(raw.target_amount || '') : '', deadline: raw?.deadline ? raw.deadline.slice(0, 10) : '',
    priority: raw ? (Number(raw.priority) <= 2 ? 1 : Number(raw.priority) <= 3 ? 3 : 5) : 3,
    recurring: Boolean(raw?.is_recurring), frequency: raw?.frequency || 'monthly',
  });
  const [steps, setSteps] = useState(() => (initial?.milestones || []).map((s) => ({ id: s.id, name: s.name, amount: String(s.target_amount) })));
  const stepsTotal = steps.reduce((a, s) => a + (parseFloat(s.amount) || 0), 0);
  const submit = (e) => {
    e.preventDefault();
    const clean = form.recurring ? [] : steps.filter((s) => s.name.trim() && parseFloat(s.amount) > 0).map((s) => ({ id: s.id, name: s.name.trim(), amount: parseFloat(s.amount) }));
    const target = clean.length ? clean.reduce((a, s) => a + s.amount, 0) : parseFloat(form.target);
    if (!form.name.trim() || !(target > 0)) return;
    onSave({ name: form.name.trim(), target, deadline: form.recurring ? null : form.deadline || null, priority: form.priority, steps: clean, recurring: form.recurring, frequency: form.frequency });
  };
  return (
    <div className="card">
      <form onSubmit={submit}>
        {!isEdit && (
          <div style={{ marginBottom: '14px' }}>
            <label className="label">Type</label>
            <Choice value={form.recurring} onChange={(v) => setForm({ ...form, recurring: v })}
              options={[{ v: false, label: 'Un objectif' }, { v: true, label: 'Chaque mois' }]} />
          </div>
        )}
        <div style={{ marginBottom: '12px' }}>
          <label className="label">Nom</label>
          <input type="text" placeholder={form.recurring ? 'Ex : loyer, scolarité, ration' : 'Ex : moto, construction, formation'} value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })} required />
        </div>
        <div style={{ display: 'flex', gap: '12px', marginBottom: '12px' }}>
          <div style={{ flex: 1 }}>
            <label className="label">{form.recurring ? 'Montant à chaque fois' : 'Montant total'}</label>
            <input type="number" inputMode="numeric" placeholder="0" value={steps.length && !form.recurring ? stepsTotal || '' : form.target}
              onChange={(e) => setForm({ ...form, target: e.target.value })} disabled={steps.length > 0 && !form.recurring} required={!steps.length || form.recurring} />
          </div>
          <div style={{ flex: 1 }}>
            {form.recurring ? (
              <>
                <label className="label">Fréquence</label>
                <select value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })}>
                  <option value="monthly">Chaque mois</option>
                  <option value="weekly">Chaque semaine</option>
                </select>
              </>
            ) : (
              <>
                <label className="label">Pour quand ?</label>
                <input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
              </>
            )}
          </div>
        </div>
        <label className="label">Importance</label>
        <div style={{ marginBottom: '14px' }}>
          <Choice value={form.priority} onChange={(v) => setForm({ ...form, priority: v })} options={PRIORITIES.map((p) => ({ v: p.v, label: p.label }))} />
        </div>
        {!form.recurring && (
          <>
            {steps.map((s, i) => (
              <div key={s.id || i} style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                <input type="text" placeholder={`Étape ${i + 1}`} value={s.name} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} style={{ flex: 2, minWidth: 0 }} />
                <input type="number" inputMode="numeric" placeholder="Montant" value={s.amount} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} style={{ flex: 1, minWidth: 0 }} />
                <button type="button" aria-label="Retirer l'étape" onClick={() => setSteps(steps.filter((_, j) => j !== i))} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" onClick={() => setSteps([...steps, { name: '', amount: '' }])}
              style={{ background: 'none', border: 'none', color: 'var(--plus)', fontWeight: 600, fontSize: '13px', cursor: 'pointer', marginBottom: '16px', padding: 0 }}>
              + {steps.length ? 'Ajouter une étape' : 'Découper en étapes (ex : fondation, murs, toiture)'}
            </button>
          </>
        )}
        <div style={{ display: 'flex', gap: '12px' }}>
          <button type="button" className="btn-secondary" onClick={onCancel}>Annuler</button>
          <button type="submit" className="btn-primary" disabled={busy} style={{ background: 'var(--plus)' }}>{isEdit ? 'Enregistrer' : 'Créer'}</button>
        </div>
      </form>
    </div>
  );
};

const ProjectCard = ({ p, facts, transactions, onAdd, onTake, onDelete, onEdit, onRealize, busy }) => {
  const m = facts.formatCurrency;
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [realizing, setRealizing] = useState(false);
  const recurring = p.raw.is_recurring;
  const typeColor = recurring ? 'var(--accent-pink)' : p.raw.is_complex ? 'var(--accent-blue)' : 'var(--plus)';
  const badge = p.done ? { text: 'Prêt', bg: 'rgba(16, 185, 129, 0.12)', color: 'var(--emerald)' }
    : p.passed ? { text: 'Date passée', bg: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-red)' }
      : p.late ? { text: 'Vigilance', bg: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-red)' }
        : recurring ? { text: 'Mensuel', bg: 'rgba(236, 72, 153, 0.1)', color: 'var(--accent-pink)' }
          : { text: 'En bonne voie', bg: 'rgba(16, 185, 129, 0.12)', color: 'var(--emerald)' };
  const need = monthNeed(p, transactions, facts.today);
  const color = p.done ? 'var(--emerald)' : p.late || p.passed ? 'var(--accent-red)' : 'var(--plus)';
  const progress = recurring ? (p.target > 0 ? Math.round(((p.target - need) / p.target) * 100) : 0) : p.progress;
  const status = recurring
    ? (need <= 0 ? 'Couvert pour ce mois-ci.' : `Encore ${m(need)} à mettre ce mois-ci.`)
    : p.done ? 'Objectif atteint.'
      : p.passed ? `Date passée. Il manquait ${m(p.rest)}.`
        : p.deadline ? `Il reste ${m(p.rest)} : ${m(p.perMonth)} par mois jusqu'au ${fmtDate(p.deadline)}.`
          : `Il reste ${m(p.rest)}.`;

  if (editing) {
    return <ProjectForm isEdit initial={p} busy={busy} onCancel={() => setEditing(false)}
      onSave={async (changes) => { await onEdit(p, changes); setEditing(false); }} />;
  }

  return (
    <div className="card plus-pad">
      <div onClick={() => setOpen(!open)} style={{ cursor: 'pointer' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(30, 62, 98, 0.05)', color: typeColor, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            {recurring ? <Calendar size={22} /> : p.raw.is_complex ? <Home size={22} /> : <Briefcase size={22} />}
          </div>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <span style={{ background: badge.bg, color: badge.color, padding: '4px 10px', borderRadius: '9999px', fontSize: '10px', fontWeight: 800, textTransform: 'uppercase' }}>{badge.text}</span>
            {!recurring && !p.done && <span style={{ background: 'var(--plus-muted)', color: 'var(--text-light)', padding: '4px 10px', borderRadius: '9999px', fontSize: '10px', fontWeight: 800, textTransform: 'uppercase', border: '1px solid var(--plus-outline)' }}>{p.label}</span>}
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '10px', marginBottom: '4px' }}>
          <h3 style={{ fontSize: '17px', minWidth: 0 }}>{p.name}</h3>
          {open ? <ChevronUp size={18} color="var(--text-light)" /> : <ChevronDown size={18} color="var(--text-light)" />}
        </div>
        <p style={{ fontSize: '12px', color: 'var(--text-light)', fontWeight: 600, marginBottom: '16px' }}>
          {recurring ? (p.raw.frequency === 'weekly' ? 'Dépense de chaque semaine' : 'Dépense de chaque mois') : p.raw.is_complex ? `Projet par étapes · ${p.milestones.length} étapes` : 'Projet simple'}
        </p>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '8px' }}>
          <span className="font-outfit free-money" style={{ fontSize: '22px', fontWeight: 800, color: 'var(--navy)' }}>{recurring ? m(p.target) : `${p.progress} %`}</span>
          <span style={{ fontSize: '11px', color: 'var(--text-light)', fontWeight: 700 }}>{recurring ? '' : `Cible : ${m(p.target)}`}</span>
        </div>
        <div style={{ width: '100%', background: 'var(--line)', borderRadius: '9999px', height: '8px', marginBottom: '12px', overflow: 'hidden' }}>
          <div style={{ width: `${Math.max(0, Math.min(100, progress))}%`, background: color, height: '100%', borderRadius: '9999px', transition: 'width 0.4s ease' }} />
        </div>
        <p style={{ fontSize: '13px', color: 'var(--text-main)' }}>
          {!recurring && <><strong>{m(p.current)}</strong> mis de côté ({p.progress} %). </>}{status}
        </p>
      </div>
      {!recurring && p.done && (realizing ? (
        <div style={{ marginTop: '14px', padding: '12px', borderRadius: '12px', background: 'var(--plus-light)' }}>
          <p style={{ fontSize: '13px', color: 'var(--text-main)', lineHeight: 1.5, marginBottom: '10px' }}>
            Vous confirmez avoir réalisé ce projet ? {m(p.current)} seront retirés de votre épargne et le projet passera dans vos réalisations.
          </p>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button className="btn-primary" disabled={busy} style={{ flex: 1, height: '38px', fontSize: '13px', background: 'var(--plus)' }} onClick={() => onRealize(p)}>Oui, réalisé</button>
            <button className="btn-secondary" disabled={busy} style={{ flex: 1, height: '38px', fontSize: '13px' }} onClick={() => setRealizing(false)}>Pas encore</button>
          </div>
        </div>
      ) : (
        <button className="btn-primary" disabled={busy} onClick={() => setRealizing(true)}
          style={{ marginTop: '14px', height: '40px', fontSize: '13px', background: 'var(--plus)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
          <CheckCircle2 size={16} /> Réaliser
        </button>
      ))}

      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} style={{ overflow: 'hidden' }}>
            {p.milestones.length > 0 && (
              <div style={{ marginTop: '14px' }}>
                <p style={{ fontSize: '12px', color: 'var(--text-light)', marginBottom: '8px' }}>Étapes</p>
                {p.milestones.map((s) => (
                  <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', marginBottom: '6px' }}>
                    {s.is_completed ? <CheckCircle2 size={16} color="var(--emerald)" /> : <Circle size={16} color="var(--text-light)" />}
                    <span style={{ flex: 1, textDecoration: s.is_completed ? 'line-through' : 'none', color: s.is_completed ? 'var(--text-light)' : 'var(--text-main)' }}>{s.name}</span>
                    <span>{m(s.target_amount)}</span>
                  </div>
                ))}
              </div>
            )}
            {!recurring && !p.done && need > 0 && (
              <p style={{ fontSize: '12px', color: 'var(--text-light)', marginTop: '10px' }}>À mettre ce mois-ci pour tenir la date : {m(need)}.</p>
            )}
            {!recurring && p.ratePerMonth > 0 && !p.done && (
              <p style={{ fontSize: '12px', color: 'var(--text-light)', marginTop: '6px' }}>
                Votre rythme réel : {m(Math.round(p.ratePerMonth / 100) * 100)} par mois{p.eta ? `, prêt vers ${p.eta.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}` : ''}.
              </p>
            )}
            <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
              <input type="number" inputMode="numeric" placeholder="Montant" value={val} onChange={(e) => setVal(e.target.value)}
                style={{ flex: 1, minWidth: 0, padding: '8px 12px', fontSize: '14px', height: '38px' }} />
              <button className="btn-primary" disabled={busy} style={{ width: 'auto', padding: '0 14px', height: '38px', fontSize: '12px', background: 'var(--plus)' }}
                onClick={() => { const v = parseFloat(val); if (v > 0) { onAdd(p, v); setVal(''); } }}>Ajouter</button>
              <button className="btn-secondary" disabled={busy} style={{ width: 'auto', padding: '0 14px', height: '38px', fontSize: '12px' }}
                onClick={() => { const v = parseFloat(val); if (v > 0) { onTake(p, Math.min(v, p.current)); setVal(''); } }}>Retirer</button>
            </div>
            {(parseFloat(val) || 0) > facts.unassigned && <p style={{ fontSize: '12px', color: 'var(--accent-orange)', marginTop: '6px' }}>Plus que votre épargne disponible ({m(facts.unassigned)}).</p>}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px', fontSize: '12px' }}>
              <button onClick={() => setEditing(true)} style={{ background: 'none', border: 'none', color: 'var(--navy)', fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, padding: 0 }}>
                <Pencil size={13} /> Modifier
              </button>
              {confirm ? (
                <span>Supprimer ce projet ?{' '}
                  <button onClick={() => onDelete(p)} style={{ background: 'none', border: 'none', color: 'var(--accent-red)', fontWeight: 600, cursor: 'pointer' }}>Oui</button>
                  <button onClick={() => setConfirm(false)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}>Non</button>
                </span>
              ) : (
                <button aria-label="Supprimer le projet" onClick={() => setConfirm(true)} style={{ background: 'none', border: 'none', color: 'var(--text-light)', cursor: 'pointer' }}><Trash2 size={14} /></button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// ------------------------------------------------------------------ screen

// ------------------------------------------------------------------ home sections

const Gauge = ({ value, color, label }) => {
  const r = 80; const c = 2 * Math.PI * r;
  return (
    <div style={{ position: 'relative', width: 160, height: 160, margin: '0 auto 20px' }}>
      <svg viewBox="0 0 176 176" style={{ width: '100%', height: '100%', transform: 'rotate(-90deg)' }}>
        <circle cx="88" cy="88" r={r} fill="transparent" stroke="var(--line)" strokeWidth="12" />
        <motion.circle cx="88" cy="88" r={r} fill="transparent" stroke={color} strokeWidth="12" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c - (value / 100) * c }} transition={{ duration: 0.8, ease: 'easeOut' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
        <span className="font-outfit" style={{ fontSize: '28px', fontWeight: 800, color: 'var(--navy)' }}>{value}</span>
        <span className="plus-kicker" style={{ fontSize: '10px' }}>{label}</span>
      </div>
    </div>
  );
};

const SectionTitle = ({ children, icon: Icon, color = 'var(--navy)', action }) => (
  <div className="plus-section-title" style={{ justifyContent: 'space-between' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      {Icon && <Icon size={18} color={color} />}
      <h3>{children}</h3>
    </div>
    {action}
  </div>
);

const IconBox = ({ icon: Icon, color = 'var(--plus)', bg = 'var(--plus-light)' }) => (
  <div style={{ width: 40, height: 40, borderRadius: 12, background: bg, color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
    <Icon size={20} />
  </div>
);

const BigNumber = ({ children, color = 'var(--navy)', size = 32 }) => (
  <span className="font-outfit free-money" style={{ fontSize: `${size}px`, color, fontWeight: 800, lineHeight: 1.1 }}>{children}</span>
);

// Tinted note box (same as the previous Plus app's daily summary and alerts).
const TINTS = {
  good: { color: 'var(--plus)', bg: 'var(--plus-light)', border: 'rgba(168, 123, 30, 0.25)' },
  danger: { color: 'var(--accent-red)', bg: 'rgba(239, 68, 68, 0.05)', border: 'rgba(239, 68, 68, 0.18)' },
  warn: { color: 'var(--accent-orange)', bg: 'rgba(245, 158, 11, 0.06)', border: 'rgba(245, 158, 11, 0.2)' },
  info: { color: 'var(--accent-blue)', bg: 'rgba(59, 130, 246, 0.05)', border: 'rgba(59, 130, 246, 0.18)' },
};
const Note = ({ tone = 'good', icon: Icon, title, children, style }) => {
  const t = TINTS[tone];
  return (
    <div style={{ padding: '16px', background: t.bg, border: `1px solid ${t.border}`, borderRadius: '16px', display: 'flex', gap: '12px', alignItems: 'flex-start', ...style }}>
      <Icon size={18} color={t.color} style={{ flexShrink: 0, marginTop: 2 }} />
      <div style={{ minWidth: 0 }}>
        <p className="font-outfit" style={{ fontSize: '13px', fontWeight: 800, color: t.color, marginBottom: '4px', lineHeight: 1.25 }}>{title}</p>
        <p style={{ fontSize: '12px', lineHeight: 1.5, color: 'var(--text-main)' }}>{children}</p>
      </div>
    </div>
  );
};

const Initials = ({ projects }) => (
  <div style={{ display: 'flex' }}>
    {projects.slice(0, 3).map((p, i) => (
      <div key={p.id} style={{ width: 22, height: 22, borderRadius: '50%', marginLeft: i ? -6 : 0, border: '1.5px solid var(--white)',
        background: p.raw.is_recurring ? 'var(--accent-pink)' : p.raw.is_complex ? 'var(--accent-blue)' : 'var(--plus)',
        color: 'white', fontSize: '9px', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {p.name.slice(0, 1).toUpperCase()}
      </div>
    ))}
  </div>
);

const HomeSections = ({ facts, score, transactions, busy, onFund, realized = [] }) => {
  const m = facts.formatCurrency;
  const goals = facts.projects.filter((p) => !p.raw.is_recurring);
  const totalTarget = goals.reduce((a, p) => a + p.target, 0);
  const totalSaved = goals.reduce((a, p) => a + p.current, 0);
  const progress = totalTarget > 0 ? Math.min(100, Math.round((totalSaved / totalTarget) * 100)) : 0;
  const plan = facts.fundMonth;
  const done = goals.filter((p) => p.done);
  const lastOp = useMemo(() => fundingHistory(transactions).find((o) => o.type === 'allocation'), [transactions]);
  const [hideOp, setHideOp] = useState(() => localStorage.getItem('dudukan_plus_hidden_op'));
  const ins = useMemo(() => dashboardInsights(facts), [facts]);

  // Alerts: what needs attention, most serious first.
  const alerts = [];
  facts.projects.filter((p) => p.passed).forEach((p) => alerts.push({ tone: 'danger', icon: Calendar, title: `${p.name} : date dépassée`, text: `Il manquait ${m(p.rest)}. Choisissez une nouvelle date dans Projets pour relancer le calcul.` }));
  done.forEach((p) => alerts.push({ tone: 'good', icon: CheckCircle2, title: `${p.name} est prêt`, text: 'Objectif atteint. Confirmez sa réalisation dans Projets avec le bouton Réaliser.' }));
  facts.projects.filter((p) => p.late && !p.passed && !p.done).forEach((p) => alerts.push({ tone: 'danger', icon: AlertTriangle, title: `${p.name} prend du retard`, text: `À votre rythme, il ne sera pas prêt à temps. Il faut ${m(p.perMonth)} par mois.` }));
  if (plan.shortfall > 0) alerts.push({ tone: 'warn', icon: Wallet, title: 'Épargne insuffisante ce mois-ci', text: `Vos projets demandent ${m(plan.totalNeed)}, il manque ${m(plan.shortfall)}. Mettez de côté dans Épargne ou repoussez le moins urgent.` });
  facts.projects.filter((p) => !p.done && !p.raw.is_recurring && p.deadline && p.daysToDeadline >= 0 && p.daysToDeadline <= 30 && p.rest > 0)
    .forEach((p) => alerts.push({ tone: 'warn', icon: Calendar, title: `${p.name} : échéance dans ${p.daysToDeadline} jour${p.daysToDeadline > 1 ? 's' : ''}`, text: `Il reste ${m(p.rest)} à réunir.` }));
  facts.projects.filter((p) => !p.done && !p.raw.is_recurring && !p.deadline)
    .forEach((p) => alerts.push({ tone: 'info', icon: Info, title: `${p.name} n'a pas de date`, text: 'Sans date, je ne peux pas calculer l’effort mensuel. Ajoutez-en une dans Projets.' }));

  if (!facts.projects.length) return null;
  const contributing = plan.lines.map((l) => l.project);

  return (
    <>
      {/* Point du jour */}
      <Note tone={ins.point.tone} icon={ins.point.tone === 'danger' ? AlertTriangle : ins.point.tone === 'warn' ? Info : CheckCircle2} title={ins.point.title} style={{ marginBottom: '20px' }}>
        {ins.point.text}
      </Note>

      {/* Progression globale */}
      <div className="card plus-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <span className="plus-kicker">Progression globale</span>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '6px' }}>
              <BigNumber>{progress} %</BigNumber>
              {ins.fundedThisMonth > 0 && totalTarget > 0
                ? <span style={{ fontSize: '12px', color: 'var(--plus)', fontWeight: 700 }}>+{Math.max(1, Math.round((ins.fundedThisMonth / totalTarget) * 100))} % ce mois-ci</span>
                : <span style={{ fontSize: '12px', color: 'var(--plus)', fontWeight: 700 }}>Avancement cumulé</span>}
            </div>
          </div>
          <IconBox icon={Activity} color="var(--plus)" bg="var(--plus-light)" />
        </div>
        <div style={{ marginTop: '20px' }}>
          <div style={{ width: '100%', background: 'var(--line)', borderRadius: '9999px', height: '8px', marginBottom: '10px', overflow: 'hidden' }}>
            <motion.div initial={{ width: 0 }} animate={{ width: `${progress}%` }} transition={{ duration: 0.8 }} style={{ background: 'var(--plus)', height: '100%', borderRadius: '9999px' }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-light)', fontWeight: 700 }}>
            <span>{m(totalSaved)}</span><span>Objectif global : {m(totalTarget)}</span>
          </div>
        </div>
        {(ins.progressNote.text || ins.projection) && (
          <div style={{ marginTop: '16px', borderTop: '1px solid var(--plus-outline)', paddingTop: '14px' }}>
            {ins.progressNote.text && <p style={{ fontSize: '12px', fontWeight: 700, color: TINTS[ins.progressNote.tone].color, marginBottom: ins.projection ? '4px' : 0 }}>{ins.progressNote.text}</p>}
            {ins.projection && <p style={{ fontSize: '12px', lineHeight: 1.5, color: 'var(--text-light)' }}>{ins.projection}</p>}
          </div>
        )}
      </div>

      {/* Effort conseillé */}
      <div className="card plus-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <span className="plus-kicker">Effort conseillé ce mois</span>
            <div style={{ marginTop: '6px' }}><BigNumber color={plan.totalNeed ? 'var(--navy)' : 'var(--text-light)'}>{m(plan.totalNeed)}</BigNumber></div>
            <p style={{ fontSize: '11px', color: plan.totalNeed === 0 || plan.shortfall === 0 ? 'var(--plus)' : 'var(--accent-orange)', margin: '6px 0 0', lineHeight: 1.4, fontWeight: 600 }}>
              {plan.totalNeed === 0 ? 'Vos projets sont à jour pour ce mois-ci.' : plan.shortfall > 0 ? `Il manque ${m(plan.shortfall)} dans votre épargne.` : 'Contribution recommandée, couverte par votre épargne disponible.'}
            </p>
            {ins.effortNote && <p style={{ fontSize: '11px', color: 'var(--text-light)', marginTop: '4px', lineHeight: 1.4 }}>{ins.effortNote}</p>}
          </div>
          <IconBox icon={Zap} color="var(--navy)" bg="rgba(26, 43, 72, 0.06)" />
        </div>
        <div style={{ marginTop: '16px', borderTop: '1px solid var(--plus-outline)', paddingTop: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-light)' }}>
            {contributing.length ? `Réparti sur ${contributing.length} projet${contributing.length > 1 ? 's' : ''} actif${contributing.length > 1 ? 's' : ''}` : 'Aucun projet à financer ce mois-ci'}
          </span>
          <Initials projects={contributing} />
        </div>
        {plan.lines.length > 0 && (
          <button className="btn-primary" disabled={busy} style={{ marginTop: '16px', background: 'var(--plus)' }} onClick={() => onFund(plan.lines, 'auto')}>
            {busy ? 'Financement…' : `Financer ${m(plan.total)} maintenant`}
          </button>
        )}
      </div>

      {/* Score du plan */}
      {score && (
        <div className="card" style={{ padding: '32px 24px', textAlign: 'center' }}>
          <Gauge value={score.score} color={SCORE_COLOR[score.level]} label="Score du plan" />
          <h3 style={{ fontSize: '17px', marginBottom: '6px' }}>{score.title}</h3>
          <p style={{ fontSize: '12px', color: 'var(--text-light)', lineHeight: 1.5 }}>{score.desc}</p>
        </div>
      )}

      {/* Alertes */}
      {alerts.length > 0 && (
        <>
          <SectionTitle icon={AlertTriangle} color="var(--accent-red)">Alertes et vigilance</SectionTitle>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {alerts.slice(0, 4).map((a, i) => <Note key={i} tone={a.tone} icon={a.icon} title={a.title}>{a.text}</Note>)}
          </div>
        </>
      )}

      {/* Priorités immédiates */}
      {plan.lines.length > 0 && (
        <>
          <SectionTitle icon={Award} color="var(--plus)">Priorités immédiates</SectionTitle>
          {plan.lines.slice(0, 3).map((l) => (
            <div key={l.project.id} className="card" style={{ padding: '20px', display: 'flex', alignItems: 'center', gap: '14px' }}>
              <IconBox icon={l.project.raw.is_recurring ? Repeat : TrendingUp} color="var(--navy)" bg="rgba(26, 43, 72, 0.06)" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <h4 style={{ fontSize: '14px', marginBottom: '2px' }}>{l.project.name}</h4>
                <p style={{ fontSize: '12px', color: 'var(--text-light)', lineHeight: 1.4 }}>
                  {l.project.raw.is_recurring ? 'Dépense de chaque mois' : l.completes ? 'Ce versement termine le projet' : l.project.late || l.project.passed ? 'En retard, à financer en premier' : `À mettre ce mois-ci · ${l.project.progress} % atteint`}
                </p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span className="free-money" style={{ fontSize: '14px', fontWeight: 800, color: 'var(--navy)', display: 'block', whiteSpace: 'nowrap' }}>{m(l.amount)}</span>
                <button disabled={busy} onClick={() => onFund([l], 'auto')}
                  style={{ marginTop: '6px', padding: '7px 12px', background: 'var(--surface-strong)', color: 'white', border: 'none', borderRadius: '12px', fontFamily: 'Outfit, sans-serif', fontSize: '11px', fontWeight: 800, cursor: 'pointer', boxShadow: '0 4px 12px rgba(30, 62, 98, 0.15)' }}>
                  Financer
                </button>
              </div>
            </div>
          ))}
        </>
      )}

      {/* Réalisations */}
      {realized.length > 0 && (
        <>
          <SectionTitle icon={CheckCircle2} color="var(--plus)">Réalisations</SectionTitle>
          {realized.slice(0, 5).map((r) => ({ id: r.id, name: r.name, target: Number(r.target_amount) || 0 })).map((p) => (
            <div key={p.id} className="card" style={{ padding: '20px', display: 'flex', alignItems: 'center', gap: '14px' }}>
              <IconBox icon={CheckCircle2} color="var(--plus)" bg="var(--plus-light)" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <h4 style={{ fontSize: '14px', marginBottom: '2px' }}>{p.name}</h4>
                <p style={{ fontSize: '12px', color: 'var(--text-light)' }}>Réalisé · {m(p.target)}</p>
              </div>
            </div>
          ))}
        </>
      )}

      {/* Suivi de la dernière répartition */}
      {lastOp && String(lastOp.id) !== hideOp && (
        <div className="card plus-pad plus-op-card" style={{ marginTop: '28px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={20} color="var(--plus)" />
              <h3 style={{ fontSize: '18px' }}>{lastOp.mode === 'auto' ? 'Suivi de la dernière répartition' : 'Suivi de la dernière opération'}</h3>
            </div>
            <button onClick={() => { localStorage.setItem('dudukan_plus_hidden_op', String(lastOp.id)); setHideOp(String(lastOp.id)); }}
              style={{ background: 'none', border: 'none', color: 'var(--text-light)', fontSize: '11px', cursor: 'pointer', textDecoration: 'underline', fontWeight: 700 }}>Masquer</button>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-light)', lineHeight: 1.4, marginBottom: '20px' }}>
            {lastOp.mode === 'auto' ? 'Répartition automatique validée' : 'Financement manuel effectué'} le {fmtDate(lastOp.date)} pour un total de <strong style={{ color: 'var(--navy)' }}>{m(lastOp.total)}</strong>.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {lastOp.items.map((t) => {
              const p = facts.projects.find((x) => x.id === t.projectId);
              const share = lastOp.total > 0 ? Math.round((t.amount / lastOp.total) * 100) : 0;
              const gain = p && p.target > 0 ? Math.round((t.amount / p.target) * 100) : 0;
              return (
                <div key={t.id} style={{ padding: '14px 12px', background: 'var(--plus-muted)', border: '1px solid var(--plus-outline)', borderRadius: '16px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px', gap: '8px' }}>
                    <div style={{ minWidth: 0 }}>
                      <h4 style={{ fontSize: '15px' }}>{t.projectName || p?.name || 'Projet'}</h4>
                      <span style={{ fontSize: '11px', color: 'var(--text-light)', fontWeight: 600 }}>
                        {p?.raw.is_recurring ? 'Mensuel récurrent' : p?.raw.is_complex ? 'Projet par étapes' : 'Projet simple'}
                      </span>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <span className="free-money" style={{ fontSize: '14px', color: 'var(--plus)', fontWeight: 800, display: 'block', whiteSpace: 'nowrap' }}>+{m(t.amount)}</span>
                      <span style={{ fontSize: '11px', color: 'var(--text-light)' }}>{share} % de la répartition</span>
                    </div>
                  </div>
                  {p && !p.raw.is_recurring && (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', padding: '10px 0', borderTop: '1px solid var(--plus-outline)', borderBottom: '1px solid var(--plus-outline)', marginBottom: gain > 0 ? '12px' : 0 }}>
                        <div>
                          <span style={{ fontSize: '11px', color: 'var(--text-light)', display: 'block' }}>Financement actuel</span>
                          <span className="free-money" style={{ fontSize: '13px', color: 'var(--navy)', fontWeight: 700 }}>{m(p.current)} ({p.progress} %)</span>
                        </div>
                        <div>
                          <span style={{ fontSize: '11px', color: 'var(--text-light)', display: 'block' }}>Reste à financer</span>
                          <span className="free-money" style={{ fontSize: '13px', color: 'var(--navy)', fontWeight: 700 }}>{m(p.rest)}</span>
                        </div>
                      </div>
                      {gain > 0 && (
                        <div style={{ fontSize: '12px', color: 'var(--plus)', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                          <TrendingUp size={14} /> Le financement a progressé de +{gain} % grâce à cette opération.
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
};

const ProjectsSummary = ({ facts }) => {
  const m = facts.formatCurrency;
  const goals = facts.projects.filter((p) => !p.raw.is_recurring);
  const open = goals.filter((p) => !p.done);
  const target = goals.reduce((a, p) => a + p.target, 0);
  const saved = goals.reduce((a, p) => a + p.current, 0);
  const progress = target > 0 ? Math.min(100, Math.round((saved / target) * 100)) : 0;
  const late = open.filter((p) => p.late || p.passed).length;
  const next = open.filter((p) => p.deadline && !p.passed).sort((x, y) => x.daysToDeadline - y.daysToDeadline)[0];
  const rate = open.reduce((a, p) => a + p.ratePerMonth, 0);
  const trend = !open.length ? 'Tous vos objectifs sont atteints.'
    : late ? `${late} projet${late > 1 ? 's' : ''} en retard : augmentez les versements ou repoussez une date.`
      : rate > 0 ? `environ ${m(Math.round(rate / 100) * 100)} par mois sur vos projets. Rythme tenu.`
        : 'aucun versement ces derniers mois. Financez vos projets pour lancer le rythme.';
  const stat = (label, value) => (
    <div>
      <span className="plus-kicker" style={{ marginBottom: '4px' }}>{label}</span>
      <span className="free-money" style={{ fontWeight: 800, color: 'var(--navy)', fontSize: '15px' }}>{value}</span>
    </div>
  );
  return (
    <div className="card plus-pad">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <span className="plus-kicker">Financement global</span>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '6px' }}>
            <BigNumber>{progress} %</BigNumber>
            <span style={{ fontSize: '12px', color: 'var(--plus)', fontWeight: 700 }}>{open.length} en cours</span>
          </div>
        </div>
        <IconBox icon={Briefcase} />
      </div>
      <div style={{ width: '100%', background: 'var(--line)', borderRadius: '9999px', height: '8px', margin: '20px 0', overflow: 'hidden' }}>
        <motion.div initial={{ width: 0 }} animate={{ width: `${progress}%` }} transition={{ duration: 0.8 }} style={{ background: 'var(--plus)', height: '100%', borderRadius: '9999px' }} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
        {stat('Cible', m(target))}
        {stat('Reste à financer', m(Math.max(0, target - saved)))}
        {stat('Délai', next ? fmtDate(next.deadline, false) : '-')}
        {stat('Déjà réuni', m(saved))}
      </div>
      <div style={{ marginTop: '16px', borderTop: '1px solid var(--plus-outline)', paddingTop: '16px', display: 'flex', gap: '8px', alignItems: 'flex-start' }}>
        <TrendingUp size={16} color={late ? 'var(--accent-red)' : 'var(--plus)'} style={{ flexShrink: 0, marginTop: 1 }} />
        <p style={{ fontSize: '12px', lineHeight: 1.5, color: late ? 'var(--accent-red)' : 'var(--text-main)' }}><strong>Tendance :</strong> {trend}</p>
      </div>
    </div>
  );
};

const SavingsSplit = ({ facts }) => {
  const m = facts.formatCurrency;
  const total = Math.max(facts.savings, facts.committed);
  const pc = total > 0 ? Math.round((facts.committed / total) * 100) : 0;
  const part = (color, label, pct, value, valueColor) => (
    <div>
      <span className="plus-kicker" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '4px' }}>
        <span style={{ width: 8, height: 8, borderRadius: 4, background: color }} />{label} · {pct} %
      </span>
      <span className="free-money" style={{ fontWeight: 800, color: valueColor, fontSize: '15px' }}>{value}</span>
    </div>
  );
  return (
    <div className="card plus-pad">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <span className="plus-kicker">Épargne totale</span>
          <div style={{ marginTop: '6px' }}><BigNumber>{m(facts.savings)}</BigNumber></div>
        </div>
        <IconBox icon={PiggyBank} color="var(--plus)" bg="var(--plus-light)" />
      </div>
      <div style={{ display: 'flex', height: '10px', borderRadius: '9999px', overflow: 'hidden', background: 'var(--line)', margin: '20px 0' }}>
        <motion.div initial={{ width: 0 }} animate={{ width: `${pc}%` }} transition={{ duration: 0.8 }} style={{ background: 'var(--navy)' }} />
        <motion.div initial={{ width: 0 }} animate={{ width: `${100 - pc}%` }} transition={{ duration: 0.8 }} style={{ background: 'var(--plus)' }} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
        {part('var(--navy)', 'Engagée', pc, m(facts.committed), 'var(--navy)')}
        {part('var(--plus)', 'Disponible', 100 - pc, m(facts.unassigned), 'var(--plus)')}
      </div>
    </div>
  );
};

// Plus has its own bottom menu (same look as the previous Plus app; Coach replaces Profil).
const PlusNav = ({ view, onChange }) => {
  const left = [{ id: 'home', label: 'Dashboard', icon: LayoutDashboard }, { id: 'projects', label: 'Projets', icon: Briefcase }];
  const right = [{ id: 'fund', label: 'Financement', icon: Wallet }, { id: 'coach', label: 'Coach', icon: MessageCircle }];
  const Item = ({ item }) => {
    const Icon = item.icon;
    const active = view === item.id;
    return (
      <button type="button" onClick={() => onChange(item.id)} className={`plus-nav-item ${active ? 'active' : ''}`} aria-label={item.label}>
        <Icon size={20} strokeWidth={active ? 2.5 : 2} />
        <span className="label">{item.label}</span>
      </button>
    );
  };
  return (
    <nav className="plus-bottomnav">
      <div className="plus-nav-group">{left.map((i) => <Item key={i.id} item={i} />)}</div>
      <div className="plus-nav-fab-container">
        <button type="button" className="plus-nav-fab" aria-label={view === 'add' ? 'Fermer' : 'Ajouter un projet'}
          onClick={() => onChange(view === 'add' ? 'projects' : 'add')}>
          {view === 'add' ? <X size={28} strokeWidth={2.5} /> : <PlusIcon size={28} strokeWidth={2.5} />}
        </button>
      </div>
      <div className="plus-nav-group">{right.map((i) => <Item key={i.id} item={i} />)}</div>
    </nav>
  );
};

const HEADER_BTN = { width: 40, height: 40, borderRadius: 12, background: 'var(--white)', border: 'none', boxShadow: 'var(--shadow-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--navy)', flexShrink: 0 };

const TITLES = {
  home: ['Dudukan Plus', 'Votre coach et vos projets'],
  projects: ['Mes projets', 'Suivez chaque projet'],
  add: ['Nouveau projet', 'Un objectif ou une dépense de chaque mois'],
  fund: ['Financement', 'Répartir votre épargne'],
  coach: ['Mon coach', 'Posez vos questions'],
};

// Trial or monthly access ending soon: say how many days are left and offer to renew.
const AccessBanner = ({ onRenew }) => {
  const [access, setAccess] = useState(null);
  const paymentsAllowed = useAndroidPaymentsAllowed();
  useEffect(() => { supabase.rpc('plus_access_status').then(({ data }) => setAccess(data || null)); }, []);
  if (!paymentsAllowed || !access || access.lifetime || !access.access_until) return null;
  const days = Math.ceil((new Date(access.access_until) - new Date()) / 86400000);
  if (days < 0 || (!access.on_trial && days > 5)) return null;
  const when = days <= 0 ? "aujourd'hui" : days === 1 ? 'demain' : `dans ${days} jours`;
  return (
    <div className="card" style={{ background: 'var(--plus-light)', border: '1.5px solid var(--plus)', display: 'flex', alignItems: 'center', gap: '12px' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: '14px', fontWeight: 700, color: 'var(--navy)', marginBottom: '2px' }}>
          {access.on_trial ? `Essai gratuit : fin ${when}` : `Votre mois Plus se termine ${when}`}
        </p>
        <p style={{ fontSize: '12px', color: 'var(--text-light)', lineHeight: 1.4 }}>Continuez pour 500 F CFA par mois. Vos projets restent gardés.</p>
      </div>
      <button className="btn-primary" onClick={onRenew} style={{ width: 'auto', padding: '0 14px', height: '38px', fontSize: '13px', background: 'var(--plus)', flexShrink: 0 }}>Continuer</button>
    </div>
  );
};

const Plus = ({ setActiveTab, initialView = 'home', onRenew }) => {
  const finance = useFinance();
  const { user } = useAuth();
  const [view, setViewState] = useState(() => {
    const saved = localStorage.getItem('dudukan_plus_view');
    return ['home', 'projects', 'fund', 'coach'].includes(saved) ? saved : initialView;
  });
  const [data, setData] = useState({ projects: [], transactions: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('active');

  const [theme, setTheme] = useState(() => localStorage.getItem('dudukan_plus_theme') || 'light');
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('plus-dark', theme === 'dark');
    localStorage.setItem('dudukan_plus_theme', theme);
    return () => root.classList.remove('plus-dark');
  }, [theme]);
  const [pdfBusy, setPdfBusy] = useState(false);

  const setView = (v) => { setViewState(v); localStorage.setItem('dudukan_plus_view', v); window.scrollTo({ top: 0 }); };

  const reload = useCallback(async () => {
    if (!user) return;
    try { setData(await loadPlusData(user.id)); setError(''); } catch { setError('Impossible de charger vos projets. Vérifiez votre connexion.'); } finally { setLoading(false); }
  }, [user]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { if (!notice) return undefined; const t = setTimeout(() => setNotice(''), 4000); return () => clearTimeout(t); }, [notice]);

  const facts = useMemo(() => analyze({
    allExpenses: finance.allExpenses, monthExpenses: finance.expenses, allIncome: finance.allIncome, categories: finance.categories, totalIncome: finance.totalIncome, totalExpenses: finance.totalExpenses,
    savings: finance.savings, debts: finance.debts, tontines: finance.tontines, loans: finance.loans, activityDays: finance.activityDays,
    projects: data.projects.filter((p) => p.status !== 'completed'), transactions: data.transactions, formatCurrency: finance.formatCurrency,
    firstName: user?.user_metadata?.full_name?.split(' ')[0] || '',
  }), [finance, data, user]);
  // Projects the user confirmed as done: out of the project list, shown only in "Réalisations".
  const realized = useMemo(() => data.projects.filter((p) => p.status === 'completed')
    .sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at)), [data.projects]);
  const m = finance.formatCurrency;
  const score = useMemo(() => planScore(facts), [facts]);

  const run = async (fn, done) => {
    setBusy(true);
    try { await fn(); await reload(); if (done) setNotice(done); } catch { setError("L'opération n'a pas abouti. Réessayez."); } finally { setBusy(false); }
  };

  const onAction = (a) => {
    if (a.tab) setActiveTab(a.tab);
    else if (a.view) setView(a.view === 'projects' ? 'fund' : a.view);
    else if (a.ask === 'fund') setView('fund');
    else if (a.ask) { setView('coach'); setTimeout(() => window.dispatchEvent(new CustomEvent('plus-ask', { detail: a.ask })), 0); }
  };

  const fund = (lines, mode) => run(
    () => fundProjects(user.id, lines.map((l) => ({ project: l.project.raw, amount: l.amount })), mode),
    `${m(lines.reduce((a, l) => a + l.amount, 0))} répartis sur ${lines.length} projet${lines.length > 1 ? 's' : ''}.`,
  );

  const shown = facts.projects.filter((p) => (filter === 'done' ? p.done && !p.raw.is_recurring : !p.done || p.raw.is_recurring));

  const projectList = shown.map((p) => (
    <ProjectCard key={p.id} p={p} facts={facts} transactions={data.transactions} busy={busy}
      onAdd={(proj, v) => fund([{ project: proj, amount: v }], 'manual')}
      onTake={(proj, v) => run(() => takeFromProject(user.id, proj.raw, v), `${m(v)} retirés de « ${proj.name} ».`)}
      onEdit={(proj, changes) => run(() => updateProject(user.id, proj.raw, changes), 'Projet modifié.')}
      onDelete={(proj) => run(() => deleteProject(proj.raw), 'Projet supprimé.')}
      onRealize={(proj) => run(async () => {
        await realizeProject(user.id, proj.raw);
        // The money was really spent: it leaves the savings.
        finance.setSavings(Math.max(0, (Number(finance.savings) || 0) - proj.current));
      }, `« ${proj.name} » est réalisé. Bravo !`)} />
  ));

  const metrics = (
    <div className="free-metric-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px' }}>
      <div className="card free-metric-card" style={{ margin: 0 }}>
        <p style={{ color: 'var(--text-light)', fontSize: '12px', marginBottom: '4px' }}>Déjà dans mes projets</p>
        <h3 className="free-money" style={{ fontSize: '18px' }}>{m(facts.committed)}</h3>
      </div>
      <div className="card free-metric-card" style={{ margin: 0, background: 'var(--plus-light)' }}>
        <p style={{ color: 'var(--plus)', fontSize: '12px', marginBottom: '4px' }}>Épargne disponible</p>
        <h3 className="free-money" style={{ fontSize: '18px' }}>{m(facts.unassigned)}</h3>
      </div>
    </div>
  );

  const [title, subtitle] = TITLES[view];

  return (
    <div className="plus-screen">
      <motion.div key={view} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="free-screen" style={{ padding: '24px 20px' }}>
        <header style={{ marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button aria-label="Retour à mes comptes" onClick={() => setActiveTab('dashboard')}
            style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--white)', border: 'none', boxShadow: 'var(--shadow-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--navy)', flexShrink: 0 }}>
            <ArrowLeft size={20} />
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{ fontSize: '24px' }}>{title}</h1>
            <p style={{ color: 'var(--text-light)', fontSize: '14px' }}>{subtitle}</p>
          </div>
          <button aria-label="Télécharger le rapport PDF" disabled={pdfBusy || loading}
            onClick={async () => { setPdfBusy(true); try { const { downloadPlusReport } = await import('../plus/report'); await downloadPlusReport({ facts, score, transactions: data.transactions, user }); } catch { setError('Le rapport n’a pas pu être créé. Réessayez.'); } finally { setPdfBusy(false); } }}
            style={HEADER_BTN}>
            <FileDown size={20} />
          </button>
          <button aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} style={HEADER_BTN}>
            {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
          </button>
        </header>

        {error && <p style={{ color: 'var(--accent-red)', fontSize: '13px', marginBottom: '12px' }}>{error}</p>}
        {notice && <p style={{ color: 'var(--emerald)', fontSize: '13px', fontWeight: 600, marginBottom: '12px' }}>{notice}</p>}

        {view === 'home' && (
          <>
            {onRenew && <AccessBanner onRenew={onRenew} />}
            <BriefingCard facts={facts} onAction={onAction} score={score} />
            {metrics}
            {loading ? <p style={{ color: 'var(--text-light)', fontSize: '14px' }}>Chargement…</p>
              : facts.projects.length === 0 ? (
                <div className="card" style={{ background: 'var(--bg-main)', border: '1.5px solid var(--line)' }}>
                  <p style={{ fontSize: '14px', color: 'var(--text-main)', lineHeight: 1.5, marginBottom: '12px' }}>Moto, terrain, construction, loyer : créez votre premier projet. Je calcule combien y mettre chaque mois et je vous préviens s’il prend du retard.</p>
                  <button className="btn-primary" style={{ background: 'var(--plus)' }} onClick={() => setView('add')}>Créer un projet</button>
                </div>
              ) : <HomeSections facts={facts} score={score} transactions={data.transactions} busy={busy} onFund={fund} realized={realized} />}
          </>
        )}

        {view === 'projects' && (
          <>
            {!loading && facts.projects.length > 0 && <ProjectsSummary facts={facts} />}
            {facts.projects.some((p) => p.done && !p.raw.is_recurring) && (
              <Segmented value={filter} onChange={setFilter} items={[{ id: 'active', label: 'En cours' }, { id: 'done', label: 'Terminés' }]} />
            )}
            {loading ? <p style={{ color: 'var(--text-light)', fontSize: '14px' }}>Chargement…</p>
              : shown.length === 0 ? (
                <div className="card" style={{ background: 'var(--bg-main)', border: '1.5px solid var(--line)' }}>
                  <p style={{ fontSize: '14px', color: 'var(--text-main)', lineHeight: 1.5, marginBottom: '12px' }}>Aucun projet en cours.</p>
                  <button className="btn-primary" style={{ background: 'var(--plus)' }} onClick={() => setView('add')}>Créer un projet</button>
                </div>
              ) : projectList}
          </>
        )}

        {view === 'add' && (
          <ProjectForm busy={busy} onCancel={() => setView('projects')}
            onSave={(p) => run(async () => { await createProject(user.id, p); setView('projects'); }, 'Projet créé.')} />
        )}

        {view === 'fund' && (
          <>
            <SavingsSplit facts={facts} />
            {!loading && (facts.projects.some((p) => !p.done) ? <FundingCard facts={facts} transactions={data.transactions} busy={busy} onFund={fund} /> : (
              <div className="card" style={{ background: 'var(--bg-main)', border: '1.5px solid var(--line)' }}>
                <p style={{ fontSize: '14px', color: 'var(--text-main)', lineHeight: 1.5, marginBottom: '12px' }}>Aucun projet à financer pour le moment.</p>
                <button className="btn-primary" style={{ background: 'var(--plus)' }} onClick={() => setView('add')}>Créer un projet</button>
              </div>
            ))}
            <History transactions={data.transactions} formatCurrency={m} />
          </>
        )}

        {view === 'coach' && <CoachView facts={facts} onApplyPlan={(plan) => fund(plan.lines, 'auto')} applying={busy} />}
      </motion.div>
      <PlusNav view={view} onChange={setView} />
    </div>
  );
};

export default Plus;
